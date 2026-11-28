# Phase 3 Review Fixes Report

- **Brief:** `fix-phase3-review-87fc6a5a85` (`impbrf_d3303ca6b1864c72a193f087fc6a5a85`)
- **Execution:** `agex_a17bbe73de0a4151b216cb311d70e026`
- **Branch:** `feature/software-understanding` (uncommitted working tree, no push/commit/stash/reset)
- **Source review:** `plans/software-understanding/reports/review-phase3.md`

## Outcome

Fixed all **Blockers (1–6)**, all **Should fix findings (7–12 and 14)**, and the two explicitly in-scope **Finding 13** items (`cli/src/plans.ts` `bodyMarkdown` export and removing `'superseded'` from `apps/api/src/modules/delivery/delivery.decision-insights.ts`). Also fixed a pre-existing broken import (`statementRiskSchema` -> `knowledgeRiskSchema`) in `sdk/src/types/docs-progressive.ts` from WIP commit `14913a84846d` that prevented `@876/projects/contracts` from loading during API and MCP test runs. All 17 scoped non-DB test suites passed (16 fully passing; `mcp/src/agent-session-tools.test.ts` passed 27/29 with 2 pre-existing unrelated failures documented below), `pnpm check:database` passed, `prisma validate` passed, and `@876/agent-runtime` typecheck passed with 0 errors.

---

## Finding-by-Finding Status & Proof

### Blockers

#### 1. New Phase 3 routes enforce no user permission, team policy, or project role — **Fixed**
- **Changes:**
  - `apps/api/src/modules/software/knowledge.routes.ts`: Split guards into `readGuard` (`requireInternalKeyOrSession({ module: 'documentation', anyPermission: ['projects.view', 'docs.maintain'] })` + `docsTeamAuthorization()`) and `writeGuard` (`requireInternalKeyOrSession({ module: 'documentation', permission: 'docs.maintain' })` + `docsTeamAuthorization()`).
  - `apps/api/src/modules/behaviour/behaviour.routes.ts`: Mounted the same `readGuard` / `writeGuard` + `docsTeamAuthorization()`.
  - `apps/api/src/modules/software/software.routes.ts`: Mounted `anyPermission: ['projects.view', 'docs.maintain']` + `docsTeamAuthorization()` on `GET /:entityRef/understanding`.
  - `apps/api/src/modules/glossary/glossary.routes.ts`: Mounted `readGuard` / `writeGuard` with `organizationDocsTeamAuthorization()`.
  - `apps/api/src/modules/glossary/glossary.controller.ts`: Passes `res.locals[READABLE_DOCS_PROJECT_IDS]` into `actorFromRequest`.
  - `apps/api/src/modules/software/knowledge.actor.ts`: Added `readableProjectIds` support, `canWriteProject(project, actor)` (denying non-members of private projects with `404 projects/project-not-found` and `ProjectMember` `role: 'viewer'` with `403 projects/forbidden`; allowing `'lead' | 'editor' | 'member'`), and `access: 'read' | 'write'` on `resolveProjectScope`.
  - `apps/api/src/modules/software/knowledge.statements.ts`, `knowledge.parts.ts`, `apps/api/src/modules/behaviour/behaviour.service.ts`, `apps/api/src/modules/glossary/glossary.service.ts`: Passed `'write'` to `resolveProjectScope` on all mutating endpoints and checked `canWriteProject` on project-scoped glossary updates.
- **Test that proves it:** `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"enforces user permissions, private-project non-member 404, and viewer write 403 across all new routes (Blocker 1)"` (verifies `permissions: []` -> 403 on read/write, `projects.view`-only -> 200 read / 403 write, private-project non-member -> 404, `viewer` -> 403 on statement/example/setting/lifecycle/behaviour/glossary/knowledge-source writes, and `member` -> 201).

#### 2. Cross-project private-data exfiltration and existence oracle via Issue/Decision links + `entityUnderstanding` — **Fixed**
- **Changes:**
  - `apps/api/src/modules/software/knowledge.statements.ts` (`checkLinks`): Scopes `issue` lookups to `{ id, tenantId, projectId: scope.projectId }` and `decision` lookups to `{ id, tenantId, ...(actor.delegatedProjectId ? { projectId: scope.projectId } : { OR: [{ projectId: scope.projectId }, { projectId: null }] }) }`.
  - `apps/api/src/modules/behaviour/behaviour.service.ts` (`links`): Scopes `issue` lookups to `{ id, tenantId, projectId: scope.projectId }`.
  - `apps/api/src/modules/software/knowledge.understanding.ts`: Scopes `visibleEnd` (cross-entity relations), `decisionRows`, and `issueRows` to `{ projectId: actor.delegatedProjectId }` for delegated workers and `{ OR: [{ projectId: null }, { projectId: { notIn: hidden } }] }` for non-delegated callers; skips DB queries when ID arrays are empty.
- **Test that proves it:** `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"blocks cross-project Issue/Decision links and filters hidden projects in entityUnderstanding (Blocker 2)"`.

#### 3. Worker delegation scope bypass and private-project leakage on Glossary and Knowledge Sources — **Fixed**
- **Changes:**
  - `apps/api/src/modules/software/knowledge.actor.ts`: `canReadProject` checks `actor.delegatedProjectId` *before* `visibility !== 'private'`; `hiddenProjectIds` hides all non-granted projects for delegated workers and respects `actor.readableProjectIds`.
  - `apps/api/src/modules/glossary/glossary.service.ts`, `glossary.controller.ts`, `glossary/index.ts`: Scopes `listTerms` and `readableTerm` for delegated workers; adds `canAccessRepository(tenantId, repositoryId, actor, access)` enforcing `ProjectRepository` membership/visibility/write-role checks on `getSource`, `listSources`, and `upsertSource`; exports `isRepositoryInProject` and `isKnowledgeSourceInProject`.
  - `apps/api/src/modules/delivery/delivery.worker-authorization.ts`: Denies unscoped worker `GET /glossary-terms` (requires `?project=<granted>`, `?shared=true`, or orchestrator); restricts `GET /knowledge-sources`, `GET /knowledge-sources/:id`, and `PUT /knowledge-sources` to repositories/sources linked to the granted project.
  - `mcp/src/knowledge-tools.ts`, `mcp/src/tool-policy.ts`: Denies unscoped non-orchestrator `glossary_term.list` without `project` or `shared: true`; elevates `knowledge_source.list` and `knowledge_source.get` to `software.manage` so workers/readers cannot read org-wide repo sources over MCP.
- **Tests that prove it:**
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"enforces worker and private-project scoping on Glossary and Knowledge Sources (Blocker 3)"`
  - `mcp/src/gateway/security.test.ts` — `"enforces project scope for workers and denies writes to reader"` and `"sweeps every new Phase 3 operation for policy agreement, cross-project isolation, and reader write denial (Finding 12)"`
  - `mcp/src/knowledge-tools.test.ts` — `"scopes worker knowledge writes to the granted project and denies knowledge_source writes"`

#### 4. Private-project filtering in `docs.reads.ts` is unwired in `docs.controller.ts` — **Fixed**
- **Changes:**
  - `apps/api/src/modules/docs/docs.controller.ts`: Passes `actorFromRequest(req, res)` into `listNav`, `readCatalog`, `readSetMenu`, `retrieveDetail` (`retrieve` and `retrieveByKey`), `listRevisions`, and `search`.
  - `apps/api/src/modules/docs/docs.reads.ts`: Moved `resolveScope` before `if (options.includePending)` in `retrieveDetail` so non-members cannot read pending pages of a private project; enforces `canReadProject` for both private projects and delegated workers.
- **Test that proves it:** `apps/api/src/modules/docs/__tests__/docs.reads.routes.test.ts` — `"hides private-project docs from a signed-in non-member and allows a project member (Blocker 4)"` (verifies non-member receives 404 on `pages/:ref`, `pages/by-key`, and `?includePending=true`, while a project member receives 200).

#### 5. `ON DELETE NO ACTION` on five new composite FKs breaks Brief/Run/Issue/Decision/Repository deletion — **Fixed**
- **Changes:**
  - `apps/api/prisma/schema/delivery.prisma`: `Execution.briefRevision` -> `onDelete: SetNull`.
  - `apps/api/prisma/schema/knowledge.prisma`: `SoftwareStatement.decision` -> `SetNull`, `SoftwareStatement.issue` -> `SetNull`, `BehaviourChange.issue` -> `SetNull`, `GlossaryTerm.knowledgeSource` -> `Cascade` (matching `projects_glossary_terms_source_check`).
  - `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql`: Replaced the 5 `ON DELETE NO ACTION` composite FKs with PG15+ column-specific `ON DELETE SET NULL ("brief_revision_id")`, `ON DELETE SET NULL ("decision_id")`, `ON DELETE SET NULL ("issue_id")` (statements & behaviour changes), and `ON DELETE CASCADE` (glossary terms -> knowledge sources), plus a `BEFORE DELETE ON "projects_issues"` trigger (`projects_issues_clear_differs_statements_trigger`) that resets `observed = 'unknown', issue_id = NULL` on `differs` statements so Issue/Project/Tenant deletes never violate `projects_software_statements_differs_issue_check`.
- **Tests that prove it:**
  - `apps/api/src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` — `"uses non-blocking ON DELETE actions on all five composite FKs and clears differs statements on issue delete (Blocker 5)"`
  - `pnpm check:database` (0 new violations) and `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema` (valid).

#### 6. Destructive migration `brief_fold` folds across Runs, drops continuation notes on non-phase Briefs, and risks aborting on `canceled` Briefs — **Fixed**
- **Changes:** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql`:
  - Added `AND p."run_id" IS NOT DISTINCT FROM b."run_id"` and `AND s."run_id" IS NOT DISTINCT FROM r."run_id"` to `brief_fold`.
  - Retained continuation notes for every folded Brief (`WHERE revision > 1`) and added an `INSERT INTO "projects_phase_notes"` for all non-folded successor Briefs (`phase_id IS NULL`, cross-phase, or cross-Run) before dropping `predecessor_brief_id`, `lineage_kind`, and `continuation_reason`.
  - Updated surviving Brief `status` to take the latest non-`'superseded'` status in the chain (fallback `'completed'`) and advanced `"updated_at" = GREATEST(b."updated_at", l_meta."updated_at")`.
  - Mapped `'canceled'` and `'cancelled'` -> `'failed'` (`closed_at = COALESCE("closed_at", "updated_at")`) before adding `projects_briefs_status_check`.
- **Test that proves it:** `apps/api/src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` — `"folds Briefs only within the same Run, preserves continuation notes on non-folded Briefs, advances status/updated_at, and maps canceled (Blocker 6)"`.

---

### Should Fix

#### 7. PROJ-158 session-isolation gaps on shared MCP connections — **Fixed**
- **Changes:**
  - `mcp/src/gateway/session.ts`: Computed `affectsBoundSession = args.action === 'start' ? !args.parent : (!args.session || !currentBefore || args.session === currentBefore)` so child `start` never clobbers the parent's `reportedRole`.
  - `mcp/src/agent-session-tools.ts`: Refused parent-less `session.start` when `!config.principal` and `envBound` or a live `boundSession` already exists (unless reusing a matching live native work-session binding); fixed `boundSession` precedence to `config.principal?.grant.executionId ?? envBound ?? requestBound`; preserved owned live children (`detachedOwnedChildren` + `endedBoundSessionOrgs` + `releaseEndedCurrentSession` / `removeOwnedChild`) when parent ends while blocking unowned stranger IDs; removed `setCurrentSession(id)` auto-adoption on `session.update`.
  - `mcp/src/handlers.ts` (`handleBriefContext`): Enabled `sharedParentSession` for managed orchestrators (`principal.role === 'orchestrator'` or `PROJECTS_EXECUTION_ID` without matching `PROJECTS_BRIEF_ID`) and always passed `parent: { sessionId: sharedParentSession }` when joining as a shared sub-agent (never attaching to the grandparent).
- **Tests that prove it:**
  - `mcp/src/gateway/session.test.ts` — `"accepts explicit session on update/end, refuses it on start, and enforces shared-connection isolation (PROJ-158)"`
  - `mcp/src/handlers.delivery.test.ts` — `"attaches a shared sub-agent to the managed orchestrator session rather than a grandparent"`

#### 8. Cross-tenant / private-project cursor oracle on all 7 new paginated list endpoints — **Fixed**
- **Changes:** Added scoped `findFirst` cursor ownership/visibility validation before `findMany` in `listStatements` (`knowledge.statements.ts`), `listExamples`, `listSettings`, `listLifecycles` (`knowledge.parts.ts`), `listBehaviourChanges` (`behaviour.service.ts`), and `listTerms`, `listSources` (`glossary.service.ts`), returning an empty page without passing `cursor` to Prisma when the cursor is outside tenant/project/actor visibility.
- **Test that proves it:** `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"rejects foreign or hidden cursors without passing cursor to Prisma on all 7 list endpoints (Finding 8)"`.

#### 9. Broken optimistic concurrency, null-clearing, and confirmed-example protection in knowledge writes — **Fixed**
- **Changes:**
  - `apps/api/src/modules/software/knowledge.statements.ts` (`updateStatement`) and `apps/api/src/modules/glossary/glossary.service.ts` (`updateTerm`): Moved `updateMany({ where: { id, revision } })` before `*Revision.create` so concurrent PATCHes fail with `409 projects/knowledge-conflict` instead of `P2002`.
  - `apps/api/src/modules/software/knowledge.parts.ts` (`upsertSetting`): Replaced `update({ where: { id } })` with atomic `updateMany({ where: { id, revision } })` + `P2002` catch -> `projects/knowledge-conflict`; mapped `null` on `defaultValue` / `allowedValues` to `Prisma.DbNull`.
  - `apps/api/src/modules/software/knowledge.parts.ts` (`updateExample`): Blocks non-persons (`requirePerson`) from editing when `current.confirmedAt !== null`.
- **Test that proves it:** `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"prevents revision-insert race, clears setting JSON nulls, and blocks agent editing confirmed examples (Finding 9)"`.

#### 10. MCP `glossary_term.update` fetches before authorization, and project keys fail worker scope checks — **Fixed**
- **Changes:** `mcp/src/knowledge-tools.ts`:
  - Added pre-fetch capability/write-scope check (`software_change.propose` / `software.manage`) in `glossary_term.update` before calling `glossaryTerms.retrieve`.
  - Added `authorizeProjectRef` helper used by all project-scoped knowledge tools: checks tool capability first, resolves non-`prj_`/`proj_` project keys via `client.projects.retrieve` for non-orchestrators, then enforces `requireReadCapability`/`requireWriteCapability` against the canonical project ID.
- **Test that proves it:** `mcp/src/knowledge-tools.test.ts` — `"refuses glossary_term.update before calling glossaryTerms.retrieve when caller lacks write capability (Finding 10)"` and `"scopes worker knowledge writes to the granted project and denies knowledge_source writes"` (tests project key `'PROJ'` -> `'prj_1'` allow and `'OTHER'` -> `'prj_2'` deny).

#### 11. Migration non-transactional / re-run footguns — **Fixed**
- **Changes:** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql`:
  - `CREATE OR REPLACE FUNCTION pg_temp.uuidv7_hex()`.
  - Replaced `CREATE TEMP TABLE ... ON COMMIT DROP` with `DROP TABLE IF EXISTS pg_temp.<name>; CREATE TEMP TABLE <name> AS ...` and explicit `DROP TABLE IF EXISTS pg_temp.dependency_map, pg_temp.brief_revision_seed, pg_temp.brief_fold;`.
  - Added `IF EXISTS` to `DROP CONSTRAINT`, `DROP INDEX`, and `DROP COLUMN` statements.
- **Test that proves it:** `apps/api/src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` — `"avoids non-transactional ON COMMIT DROP and uses OR REPLACE / IF EXISTS (Finding 11)"`.

#### 12. Deleted/weakened tests and missing Phase 3 DB test coverage — **Fixed**
- **Changes:**
  - `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts`: Restored the 3 non-`superseded` quorum assertions (`[completed, ready]`, `[failed, failed]`, `[completed, failed]`) and the mixed `[completed, failed]` `cascadeBriefTerminal` test.
  - `apps/api/src/modules/delivery/__tests__/delivery.decision-migration.integration.test.ts`: Restored the 80-line backfill SQL integration test (updated `decision_markdown` -> `body_markdown`).
  - `mcp/src/gateway/security.test.ts`: Added `"sweeps every new Phase 3 operation for policy agreement, cross-project isolation, and reader write denial (Finding 12)"` sweeping all 25+ Phase 3 operations across policy coverage, reader denial (0 fetches), worker disallowed ops & foreign-project denial (0 data-endpoint fetches), unscoped/foreign glossary list denial, and `glossary_term.get` foreign-project denial.
  - `apps/api/src/modules/software/knowledge.integration.test.ts`: Expanded DB integration coverage with `setting`, `lifecycle`, `behaviour`, `glossary`, `knowledgeSource`, private-project exclusion (`projects.list`, `listPortfolioProjects`, `glossary.listTerms`), and HTTP route checks.
- **Tests that prove it:**
  - `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts` (37/37 passed)
  - `mcp/src/gateway/security.test.ts` (44/44 passed)
  - DB-gated integration tests (`delivery.decision-migration.integration.test.ts`, `knowledge.integration.test.ts`) were restored/expanded and checked against `apps/api` TypeScript compilation (0 errors in those files), but not executed against a live DB (see "Not done").

#### 13. Incomplete Phase 3 contract updates and scope creep — **Scoped items fixed; remainder out of scope**
- **In-scope fixes completed:**
  - `cli/src/plans.ts` (`formatDecisionFile`): Reads `bodyMarkdown` (plus optional `category` / `adrNumber`), removing references to deleted `contextMarkdown`/`decisionMarkdown`/`rationaleMarkdown`/`verificationMarkdown`.
  - `apps/api/src/modules/delivery/delivery.decision-insights.ts`: Removed `'superseded'` from `TERMINAL_BRIEF_STATUSES`.
- **Tests that prove it:**
  - `cli/src/plans.test.ts` (33/33 passed, including `"writes expected files with front matter and sections for a mocked Plan, two Briefs (one child) and one Decision"` verifying `bodyMarkdown` export).
  - `apps/api/src/modules/delivery/__tests__/delivery.decision-inbox.test.ts` (4/4 passed) and `@876/projects-api` typecheck (0 errors in `delivery.decision-insights.ts`).
- **Out of scope per brief (not done):** Extending `docs.undecided.ts`/`docs.why.ts`/`docs.changes.ts` or reverting unrelated `src/**` / Fix Batch B / Fix Batch C changes.

#### 14. Pre-launch compatibility shims, duplicate aliases, and mock-workaround optional calls — **Fixed**
- **Changes:**
  - `mcp/src/software-tools.ts`: Removed optional chaining and `.catch(...)` on `client.knowledge.statements.list` and `client.knowledge.glossaryTerms.list`; appends explicit `Warning:` lines when either call returns an API error.
  - `mcp/src/handlers.ts`, `mcp/src/schemas.ts`, `mcp/src/gateway/context.ts`: Removed duplicate `nextStartingAfter` alias on `issues.list` (kept `nextCursor`) and duplicate `sessionId` alias on `briefContext` (kept `executionId`).
  - `apps/api/src/modules/projects/projects.serializers.ts`: Made `visibility: string` required on `ProjectRow` & `SerializedProject` and serialized `visibility: row.visibility` directly.
  - `cli/src/daemon/preflight.ts`: Removed dead legacy `claudeProfileMissingMcp`; updated `cli/src/daemon/claude-profile-mcp.test.ts` to test `checkProfileMcpTools`.
- **Tests that prove it:**
  - `mcp/src/software-tools.test.ts` (2/2 passed, including `"surfaces agreed-rule and glossary errors as warnings in context.docs instead of silently swallowing them (Finding 14)"`)
  - `mcp/src/handlers.test.ts` (38/38 passed), `mcp/src/handlers.delivery.test.ts` (56/56 passed), `mcp/src/gateway/session.test.ts` (6/6 passed), `mcp/src/gateway/definitions.test.ts` (7/7 passed)
  - `apps/api/src/modules/projects/__tests__/project-reads.routes.test.ts` (37/37 passed), `apps/api/src/modules/projects/__tests__/projects.test.ts` (19/19 passed)
  - `cli/src/daemon/claude-profile-mcp.test.ts` (3/3 passed)

#### Additional pre-existing blocker fixed to unblock verification
- `sdk/src/types/docs-progressive.ts`: Replaced nonexistent `statementRiskSchema` import/reference (introduced in WIP commit `14913a84846d`) with canonical `knowledgeRiskSchema` from `sdk/src/types/knowledge.ts`. Without this 2-line fix, importing `@876/projects/contracts` threw `TypeError: Cannot read properties of undefined (reading 'nullable')` at module load across API and MCP tests.

---

## Verification (Exact Commands & Observed Results)

All test suites were run strictly **one at a time** with `--maxWorkers=1`.

| Command | Result | Observed |
| --- | --- | --- |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/software/knowledge.auth.routes.test.ts` | **PASS** | 1 file, 9/9 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs.reads.routes.test.ts` | **PASS** | 1 file, 21/21 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.status-cascade.test.ts` | **PASS** | 1 file, 37/37 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` | **PASS** | 1 file, 3/3 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/project-reads.routes.test.ts` | **PASS** | 1 file, 37/37 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/projects.test.ts` | **PASS** | 1 file, 19/19 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` | **PASS** | 1 file, 30/30 tests passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.decision-inbox.test.ts` | **PASS** | 1 file, 4/4 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/knowledge-tools.test.ts` | **PASS** | 1 file, 5/5 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/software-tools.test.ts` | **PASS** | 1 file, 2/2 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/session.test.ts` | **PASS** | 1 file, 6/6 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/security.test.ts` | **PASS** | 1 file, 44/44 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/handlers.test.ts` | **PASS** | 1 file, 38/38 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/handlers.delivery.test.ts` | **PASS** | 1 file, 56/56 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/definitions.test.ts` | **PASS** | 1 file, 7/7 tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/agent-session-tools.test.ts` | **27/29 PASS (2 pre-existing failures)** | 27 passed; 2 failed outside our edits: (1) `"returns execution and run identifiers in session start text"` hit `.876/project.json` org mismatch (`org_fa2cfb...` vs `org_test_123`) in this live repo checkout; (2) `"ships safe text and matching resources"` failed pre-existing `WORKER_INSTRUCTIONS` word budget (`493 > 480`). |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/plans.test.ts` | **PASS** | 1 file, 33/33 tests passed |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon/claude-profile-mcp.test.ts` | **PASS** | 1 file, 3/3 tests passed |
| `pnpm check:database` | **PASS** | `ok (645 known violations in the baseline)` (exit 0) |
| `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema` | **PASS** | `The schemas at prisma/schema are valid` (5 expected PG15+ advisory warnings for column-specific `SetNull`, exit 0) |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` | **PASS** | Exit 0, 0 errors |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | **Pre-existing failure (exit 2)** | 0 errors in touched `sdk/src/types/docs-progressive.ts`; 1 pre-existing error in untouched `sdk/src/resources/projects.test.ts:16` (missing `visibility` on `sampleProject`). |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api typecheck` | **Pre-existing failures (exit 2)** | 0 errors in any touched production file; 2 errors initially found in our restored/expanded DB test files (`delivery.decision-migration.integration.test.ts`, `knowledge.integration.test.ts`) were fixed; remaining 250+ errors are pre-existing across untouched files on `feature/software-understanding` (plus 1 pre-existing `IncomingMessage` error at `docs.reads.routes.test.ts:155`). |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` | **Pre-existing failures (exit 2)** | Fixed our 3 new TS issues (`knowledge-tools.ts:847` `targetProject` union, `security.test.ts:1311`, `knowledge-tools.test.ts:506`). Remaining errors are pre-existing from `sdk/src/resources/knowledge.ts` returning `unknown` under Zod v4 `z.ZodTypeAny`, plus pre-existing `format.test.ts:334`, `security.test.ts:1169`, and `knowledge-tools.test.ts:561,566`. |

---

## Not Done

1. **No database migrations or live-DB integration tests were run** (`PROJECTS_KNOWLEDGE_DB_TESTS=1` and `PROJECTS_DELIVERY_DB_TESTS=1` were NOT executed), per brief instruction ("Do not run migrations against any real database"). Structural SQL assertions for Blockers 5, 6, and Finding 11 were verified in `knowledge-migration.sql.test.ts`, and `prisma validate` + `pnpm check:database` passed.
2. **Out-of-scope Finding 13 items were not touched**, per brief: did not wire `listUndecidedStatements` / `listBehaviourChangesForIssues` into `docs.undecided.ts`, `docs.why.ts`, or `docs.changes.ts`, and did not revert unrelated `src/**` or Fix Batch B/C edits.
3. **Review Nits were not changed**, per brief ("editing only what each finding names"): did not alter glossary case-sensitivity index, `handleIssuesList` cursor check, `plans/mcp-tool-surface/guidance/tools.json`, dead orchestrator child-session MCP branch, or `updateBehaviourChange` read-outside-transaction.
4. **Pre-existing branch-wide TypeScript and `agent-session-tools.test.ts` failures outside our findings were not modified** (`sdk/src/resources/projects.test.ts:16`, `sdk/src/resources/knowledge.ts` Zod v4 `z.ZodTypeAny` typing, untouched `apps/api` TS errors, `WORKER_INSTRUCTIONS` word budget 493 > 480, and `.876/project.json` org mismatch in `agent-session-tools.test.ts`).
5. **No dev servers were started, no commits/pushes/branch switches/stashes/resets were performed, and no full repo-wide lint/test sweep was run.**
