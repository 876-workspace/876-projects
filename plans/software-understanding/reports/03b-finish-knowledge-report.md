# Phase 3 Finish — Execution Report

## Outcome

All seven work items from `plans/software-understanding/briefs/03b-finish-knowledge.md` are implemented and verified with unit and route tests, zero ESLint errors on all changed files, and zero TypeScript errors across SDK, root Next.js/screens, MCP, CLI, and all newly created/edited API code.

Two pre-existing merge-base failures remain outside this brief's scope and are reported honestly below:
1. Root `NODE_OPTIONS=--max-old-space-size=4096 pnpm typecheck` exits `2` at `@876/projects-api typecheck` due to `249` pre-existing PROJ-162 merge-base errors (down from the `252` baseline recorded in `fix-phase3-review-2-report.md`); `check:database`, `prisma validate`, `@876/projects` (SDK), root `./node_modules/.bin/tsc --noEmit` (Next.js/screens), `@876/projects-mcp`, and `@876/agent-runtime` (CLI) all exit `0`.
2. Full SDK suite (`pnpm --filter @876/projects exec vitest run --maxWorkers=1`) passes `222/223` files (`2242/2243` tests); the sole failure is the pre-existing merge-base test `src/client.test.ts > client / runtime > exposes the workflow automation namespaces` (proven pre-existing on merge-base `38668ae4` / commit `a585b1c4` in `plans/software-understanding/reports/fix-suites-report.md`).

All required API suites (`delivery`, `plans`, `docs`, `projects`, `issues`, `releases`, plus `software`/`behaviour`/`glossary`/`agent-sessions`), full `mcp`, full `cli`, and all 13 touched web test files passed with exit code `0`.

## Item-by-Item Status

### (1) MCP resources & `projects_context` agreed rules and terms — **Done**
- **Verified already present on branch `HEAD` (`6ade6884`)**:
  - All 7 MCP resources (`statement`, `example`, `setting`, `lifecycle`, `glossary_term`, `behaviour_change`, `knowledge_source` — 26 operations) registered in `mcp/src/catalog.ts`, `mcp/src/tool-policy.ts`, `mcp/src/knowledge-tools.ts`, and `mcp/src/gateway/summaries.ts`.
  - `projects_context` (`context.docs` in `mcp/src/software-tools.ts`) returns bounded agreed rules and glossary terms within size caps.
- **Extended in this run**:
  - `mcp/src/software-tools.ts`: extended `change_tour.get` text summary to include `Behaviour changes:` and `Statements:` lines when returned by the API.
- **Tests proving it**:
  - `mcp/src/knowledge-tools.test.ts` (covers all 7 resources, agreed rules & glossary terms in `projects_context` within size caps).
  - `mcp/src/gateway/security.test.ts` (sweeps all 26 new Phase 3 operations across policy/authorization checks).
  - `mcp/src/software-tools.test.ts` (verifies `change_tour.get` renders `Behaviour changes:` and `Statements:` in text output).

### (2) Work item 6 of Brief 03 (single home for rules, docs/software callers) — **Done**
- **Implemented / wired**:
  - **Statements from business-rule pages & pages rendered from them (D15)**: `apps/api/src/modules/docs/docs.units.repository.ts` strips `rule`, `status`, and `openQuestions` from stored business-rule `fields` JSON on write, syncs them to `SoftwareStatement` via `syncBusinessRulePageStatements`, and renders them back on read in `docs.units.repository.ts` and `docs.reads.ts` via `renderBusinessRuleFieldsFromStatements`. Added and exported `migrateBusinessRulePagesToStatements(tenantId, projectId)` in `apps/api/src/modules/docs/docs.units.repository.ts` and `apps/api/src/modules/docs/index.ts` to idempotently migrate existing business-rule pages and strip duplicated fields.
  - **`docs.undecided`**: wired `listUndecidedStatements(tenantId, projectId)` in `apps/api/src/modules/docs/docs.undecided.ts` (statements mapped first with `statementId`, `recommendedAnswer`, `risk`, deduplicated against legacy JSON fields, sorted riskiest-first within rank) and enforced private-project `canReadProject`/`canWriteProject` checks via `actor`.
  - **`docs.known`**: wired `listUndecidedStatements(tenantId, projectId, { entityIds, limit })` into `knownForPaths()` and `extractUndecided()` in `apps/api/src/modules/docs/docs.known.ts`.
  - **`docs.why`**: wired `listEntityStatements(tenant.id, project.id, [entity.id], 50)` in `apps/api/src/modules/docs/docs.why.ts`, pulls statement-linked Decisions in project scope, returns `statements`, and enforces `canReadProject`.
  - **`docs.changes`**: wired `listBehaviourChangesForIssues(tenant.id, project.id, issueIds)` in `apps/api/src/modules/docs/docs.changes.ts`, filters by entity `scope` when set, attaches `behaviourChanges` per entry, and enforces `canReadProject`.
  - **`software.change-tour`**: wired `listBehaviourChangesForIssues(tenant.id, project.id, [issue.id], 20)` and `listEntityStatements(tenant.id, project.id, visibleEntityIds, 25)` in `apps/api/src/modules/software/software.change-tour.ts`, returning `behaviourChanges` and `statements`, and enforcing `canReadProject`.
  - Forwarded `actorFromRequest(req, res)` in `apps/api/src/modules/docs/docs.controller.ts` and `apps/api/src/modules/software/software.controller.ts`; exported `canWriteProject` from `apps/api/src/modules/software/index.ts`.
- **Reused vs. Deleted (required by Brief 03 Work Item 6)**:
  - **Reused**: `syncBusinessRulePageStatements`, `renderBusinessRuleFieldsFromStatements`, `stripBusinessRuleStatementFields`, `listUndecidedStatements`, `listEntityStatements`, `listBehaviourChangesForIssues`, `canReadProject`, `canWriteProject`, `actorFromRequest`, `docs.undecided`, `docs.known`, `docs.why`, `docs.changes`, `software.change-tour`, `docs.reads`, `docs.units.repository`.
  - **Deleted / removed**: duplicated `rule`, `status`, and `openQuestions` keys from stored business-rule `fields` JSON on write and via `migrateBusinessRulePagesToStatements` (making `SoftwareStatement` the single home per D15); zero compatibility shims or version fields added.
- **Tests proving it**:
  - `apps/api/src/modules/software/knowledge.business-rule-sync.test.ts` (3 tests: strip, sync preserving person-agreed intent, render back, idempotent migration).
  - `apps/api/src/modules/docs/__tests__/docs.undecided.test.ts`, `docs.known.test.ts`, `docs.why.test.ts`, `docs.why.routes.test.ts`, `docs.changes.test.ts`, and `apps/api/src/modules/software/software.change-tour.test.ts`.

### (3) Walkthrough and page-read API (API + SDK) — **Done**
- **Walkthrough API**:
  - Added `apps/api/src/modules/software/knowledge.walkthroughs.ts` with `listWalkthroughs`, `getWalkthrough`, `createWalkthrough`, `updateWalkthrough`, `deleteWalkthrough` and error code `projects/walkthrough-not-found` (`404`) in `apps/api/src/http/errors.ts`.
  - Mounted in `apps/api/src/modules/software/knowledge.controller.ts` and `knowledge.routes.ts` under `readGuard` / `writeGuard` + `docsTeamAuthorization()`.
  - Enforces private project `404` via `canReadProject`/`canWriteProject`, project-scoped `entity` & `attachmentId` (`prisma.attachmentLink`) validation, scoped pagination cursor verification, and `walkthrough.{created,updated,deleted}` audit events.
- **Page-read API**:
  - Added `apps/api/src/modules/docs/docs.page-reads.ts` with `recordPageRead` and `getPageReadsSummary`.
  - Mounted `POST /pages/:pageRef/reads` and `GET /page-reads` in `apps/api/src/modules/docs/docs.controller.ts` and `docs.routes.ts` under `requireInternalKeyOrSession({ module: 'documentation', anyPermission: ['projects.view', 'docs.maintain'] })` + `docsTeamAuthorization()`.
  - `POST` enforces private-project `404`, person-only `requirePerson(actor)` (`403 projects/knowledge-person-required` for service keys/agents), and atomic `prisma.docsPageRead.upsert` per `(pageId, userId, utcDay)`.
  - `GET` returns bounded summary (`totalReads`, `uniqueReaders`, `byPage`, `byKind`, `unreadKinds`).
- **SDK contracts & resources**:
  - `sdk/src/types/knowledge.ts`: added `KnowledgeRisk`, `walkthroughStepSchema`, `walkthroughSchema`, `walkthroughListSchema`, `walkthroughStepInputSchema`, `walkthroughInputSchema`, `walkthroughPatchSchema`, `walkthroughDeletedSchema` (all inputs `.describe(...)`-documented).
  - `sdk/src/resources/knowledge.ts`: added `walkthroughs: { list, retrieve, create, update, delete }`.
  - `sdk/src/types/docs.ts` & `sdk/src/resources/docs.ts`: added `docsPageReadRecordSchema`, `docsPageReadPageSummarySchema`, `docsPageReadKindSummarySchema`, `docsPageReadsSummarySchema`, `recordPageRead(...)`, and `pageReads(...)`.
- **Tests proving it**:
  - `apps/api/src/modules/software/knowledge.walkthroughs.routes.test.ts` (covers non-member `404`, viewer read `200` / write `403`, editor CRUD `201`/`200`/`204`, worker granted project `200`/`201`, worker other-project `403`, worker `DELETE` default-deny `403`, service-key with Team enforcement ON `200`/`201`, cross-project attachment `404`, foreign cursor rejection, and second-organization isolation `404`).
  - `apps/api/src/modules/docs/__tests__/docs.page-reads.routes.test.ts` (covers non-member `404`, viewer human `POST` `201` + `GET` `200`, missing permission `403`, worker other-project & same-project default-deny `403`, service-key `POST` `403 projects/knowledge-person-required` + `GET` `200` with Team enforcement ON, and second-organization isolation `404`).
  - `sdk/src/resources/knowledge.test.ts` and `sdk/src/resources/docs.test.ts`.

### (4) Project `visibility` in Project API and SDK — **Done**
- Verified `create`, `update`, `retrieve`, `list`, and `Project` serialization already supported `visibility` (`'organization' | 'private'`).
- Added optional `visibility` query filter across `apps/api/src/modules/projects/projects.schemas.ts`, `projects.repository.ts`, `projects.service.ts`, `sdk/src/types.ts` (`ListProjectsQuery`), and `sdk/src/resources/projects.ts`.
- **Tests proving it**:
  - `apps/api/src/modules/projects/__tests__/projects.test.ts` (visibility create, update, list filter).
  - `sdk/src/resources/projects.test.ts` (visibility create, update, list query serialization).

### (5) Worker credentials: default-deny on new routes with explicit grants only — **Done**
- Updated `apps/api/src/modules/delivery/delivery.worker-authorization.ts`:
  - Explicitly granted `GET /projects/:projectId/walkthroughs` and `GET /projects/:projectId/walkthroughs/:id` (`software.read` + `matchesGrantedProject`).
  - Explicitly granted `POST /projects/:projectId/walkthroughs` and `PATCH /projects/:projectId/walkthroughs/:id` (`software_change.propose` or `software.manage` + `matchesGrantedProject`).
  - Left `DELETE /projects/:projectId/walkthroughs/:id`, `POST /projects/:projectId/docs/pages/:pageRef/reads`, and `GET /projects/:projectId/docs/page-reads` **default-deny (`403`)** for worker tokens.
- **Tests proving it**:
  - `apps/api/src/modules/software/knowledge.walkthroughs.routes.test.ts` (granted project read/write, other-project `403`, `DELETE` default-deny `403`).
  - `apps/api/src/modules/docs/__tests__/docs.page-reads.routes.test.ts` (same-project and other-project worker default-deny `403`).

### (6) Update remaining delivery unit fixtures & `cli/src/plans.ts` — **Done**
- Verified `cli/src/plans.ts` was already updated in commit `d6c318e6` (`bodyMarkdown`, `category`, `adrNumber`); CLI suite passes `117/117` files.
- Updated all 13 remaining API test fixtures removing old Decision/Brief fields (`rationaleMarkdown`, `contextMarkdown`, `verificationMarkdown`, `predecessorBriefId`, `lineageKind`, `continuationReason`):
  - `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.brief-composition.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.delegation.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.orchestrator.integration.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.takeover.test.ts`
  - `apps/api/src/modules/delivery/__tests__/delivery.test.ts`
  - `apps/api/src/modules/delivery/delivery.context-service.test.ts`
  - `apps/api/src/modules/delivery/delivery.decision-insights.test.ts`
  - `apps/api/src/modules/delivery/delivery.decision-references.test.ts`
  - `apps/api/src/modules/docs/__tests__/docs.known.test.ts`
- Verified via `git grep -n -E 'rationaleMarkdown|contextMarkdown|decisionMarkdown|verificationMarkdown|predecessorBriefId|lineageKind|continuationReason' -- apps/api mcp sdk cli src` that zero legacy references remain in code or fixtures (only the negative assertion `expect(ORCHESTRATOR_INSTRUCTIONS).not.toContain('predecessorBriefId')` in `mcp/src/vocabulary-instructions.test.ts:38`).

### (7) Minimal screen edits for root typecheck — **Done (root web `tsc --noEmit` exits `0`; root `pnpm typecheck` blocked only by pre-existing `apps/api` baseline)**
- Updated 13 screen test fixtures under `src/features/**` to satisfy the changed `Project.visibility`, `Decision` (`category`, `adrNumber`), `DocsWhy.statements`, `DocsChanges.behaviourChanges`, `ChangeTour` (`statements`, `behaviourChanges`), and `DeliveryEvent`/`ProjectOverview.recentActivity` contracts:
  - `src/features/docs/components/docs-changes.test.tsx`
  - `src/features/docs/components/docs-why-panel.test.tsx`
  - `src/features/projects/releases/release-shipped-pill.test.tsx`
  - `src/features/projects/decisions/decision-inbox-view.test.tsx`
  - `src/features/projects/components/event-form.test.tsx`
  - `src/features/projects/components/goal-filter-bar.test.tsx`
  - `src/features/projects/components/goal-layout-form.test.tsx`
  - `src/features/projects/components/issue-filter-bar.test.tsx`
  - `src/features/projects/components/issue-form-edit.test.tsx`
  - `src/features/projects/components/task-list-form.test.tsx`
  - `src/features/projects/goal-list.test.tsx`
  - `src/features/projects/project-list.test.tsx`
  - `src/features/projects/components/activity-agent-logo.test.tsx`
- Root `./node_modules/.bin/tsc --noEmit` exits `0`, and all 13 touched web test files pass (`13/13` files, `80/80` tests).

## Verification Commands and Observed Results

All test commands were run sequentially (one package/suite at a time, `--maxWorkers=1`) with `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS`. No database migrations or DB-backed test suites were run against any real database (`.env` untouched).

| Check | Exact Command | Exit Code | Observed Result |
| --- | --- | --- | --- |
| Schema check | `pnpm check:database` | `0` | `check:database: ok (645 known violations in the baseline).` |
| Prisma validate | `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema` | `0` | `The schemas at prisma/schema are valid` |
| SDK typecheck | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | `0` | `0` errors |
| Root web typecheck | `NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/tsc --noEmit` | `0` | `0` errors |
| MCP typecheck | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` | `0` | `0` errors |
| CLI typecheck | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` | `0` | `0` errors |
| Root `pnpm typecheck` | `NODE_OPTIONS=--max-old-space-size=4096 pnpm typecheck` | `2` | Stops at `@876/projects-api typecheck`: `249` pre-existing PROJ-162 baseline TS errors (down from `252` on merge-base); `0` errors in all newly created files and `0` new errors in edited files |
| API `delivery` suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery` | `0` | `85` passed, `14` skipped (`99` files); `1159` passed, `123` skipped (`1282` tests) |
| API `plans` suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/plans` | `0` | `14` passed, `1` skipped (`15` files); `104` passed, `13` skipped (`117` tests) |
| API `docs` suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs` | `0` | `42` passed, `4` skipped (`46` files); `455` passed, `43` skipped (`498` tests) |
| API `projects` suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects` | `0` | `9` passed, `6` skipped (`15` files); `127` passed, `43` skipped (`170` tests) |
| API `issues` suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/issues` | `0` | `13` passed, `4` skipped (`17` files); `298` passed, `21` skipped (`319` tests) |
| API `releases` suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/releases` | `0` | `8` passed, `6` skipped (`14` files); `92` passed, `24` skipped (`116` tests) |
| API `software`, `behaviour`, `glossary`, `agent-sessions` | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/software src/modules/behaviour src/modules/glossary src/modules/agent-sessions/agent-session.service.test.ts` | `0` | `15` passed, `4` skipped (`19` files); `151` passed, `13` skipped (`164` tests) |
| Full MCP suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1` | `0` | `101` passed (`101` files); `1009` passed (`1009` tests) |
| Full SDK suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/projects exec vitest run --maxWorkers=1` | `1` | `222` passed, `1` failed (`223` files); `2242` passed, `1` failed (`2243` tests) — sole failure is pre-existing `src/client.test.ts > client / runtime > exposes the workflow automation namespaces` (documented on merge-base `38668ae4` in `fix-suites-report.md`) |
| Full CLI suite | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1` | `0` | `117` passed (`117` files); `1388` passed, `1` skipped (`1389` tests) |
| Touched web tests | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_KNOWLEDGE_DB_TESTS pnpm exec vitest run --maxWorkers=1 src/features/docs/components/docs-changes.test.tsx ...` (13 files) | `0` | `13` passed (`13` files); `80` passed (`80` tests) |
| ESLint (`src/` changed) | `pnpm exec eslint <13 changed src/ files>` | `0` | `0` errors, `0` warnings |
| ESLint (`apps/api/` changed) | `(cd apps/api && pnpm exec eslint <41 changed/new apps/api/ files>)` | `0` | `0` errors, `1` pre-existing warning (`delivery.delegation.test.ts:26`) |
| ESLint (`sdk/` changed) | `pnpm exec eslint <9 changed/new sdk/ files>` | `0` | `0` errors, `0` warnings |
| ESLint (`mcp/` changed) | `pnpm exec eslint <2 changed mcp/ files>` | `0` | `0` errors, `0` warnings |

## What Was Not Done

- **Real database / Neon execution**: No migrations or DB-backed integration tests were run (`PROJECTS_KNOWLEDGE_DB_TESTS` kept unset; no throwaway local Postgres provisioned; `.env` untouched per brief rules).
- **Pre-existing merge-base failures outside scope**:
  - The `249` pre-existing `@876/projects-api` TypeScript errors (PROJ-162 baseline on merge-base) causing root `pnpm typecheck` to exit `2` were not touched outside files modified for this brief.
  - The pre-existing `sdk/src/client.test.ts > exposes the workflow automation namespaces` failure on merge-base `38668ae4` was not altered or loosened.
- **Git / runtime actions**: Did not commit, push, switch branches, stash, reset, start a dev server, or run package installs.
