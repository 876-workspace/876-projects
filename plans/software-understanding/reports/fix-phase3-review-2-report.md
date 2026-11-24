# Second Phase 3 Review Fixes Report

- **Brief:** `fix-phase3-review-2-15340f6d8c` (`impbrf_44aa51ee7c66496587892e15340f6d8c`)
- **Execution:** `agex_b2a647545148479bb20d9eb0261b76bd`
- **Branch:** `feature/software-understanding` (uncommitted working tree; no commit, push, branch switch, stash, or reset)
- **Source review:** `plans/software-understanding/reports/review-phase3-fixes.md`

## Outcome

Fixed all **13 in-scope findings**: **Blockers 1–3**, **Should fix 1–8**, and both specified **Nits** ("no-op PATCH on glossary term" and "`upsertSetting` `expectedRevision` on create"), with at least one dedicated test per fix and zero deleted, skipped, or loosened tests. All 23 scoped non-DB Vitest suites passed (**328/328 tests**, exit `0`), `pnpm check:database` passed (exit `0`), `prisma validate` passed (exit `0`), `@876/projects` SDK typecheck passed (**0 errors**, exit `0`), `@876/projects-mcp` typecheck passed (**0 errors**, exit `0`, down from 117), and `@876/projects-api` typecheck stayed at the exact pre-branch PROJ-162 baseline (**252 errors**, 0 new errors in any added or modified production/new test file).

---

## Finding-by-Finding Status & Proof

### Blockers

#### Blocker 1. Service keys without an actor and delegated workers (`pjdt_`) fail Team middlewares with `503` when enforcement is ON — **Fixed**
- **Changes:**
  - `apps/api/src/http/authority.ts`: Added `hasNoPersonTeamIdentity(req, res)`, returning `true` for server-authenticated `role === 'worker'`, or `role === 'service'` when `x-actor-membership-id` is absent or blank.
  - `apps/api/src/modules/issues/issue-team-authorization.ts`: Updated `resolveIssueTeamIdentity` to return `null` before Core person lookup when `!session && hasNoPersonTeamIdentity(req, res)` (and trimmed `x-actor-membership-id`), so non-person service keys and delegated workers pass `docsTeamAuthorization()` and `organizationDocsTeamAuthorization()` while person sessions and actor-bearing service requests continue receiving full Team checks.
- **Tests that prove it:**
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"passes service keys without an actor and delegated workers through Team middlewares when enforcement is ON, while still checking persons (Blocker 1)"` (runs with `resolveTeamFlags` returning `new Set(['projects_team_access_enforcement'])`, covering service key without actor, delegated worker `pjdt_`, person without Team access -> 404/filtered, and person with Team access -> 200).
  - `apps/api/src/modules/issues/__tests__/issue-team-authorization.test.ts` — `"passes service keys without an actor and delegated workers when Team enforcement is ON (Blocker 1)"`.

#### Blocker 2. `migration.sql` reparents Run 2's top-level phase Brief under Run 1 and forbids multiple Runs on the same `PlanPhase` — **Fixed**
- **Changes:**
  - `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql`:
    - Changed the top-level Brief cleanup `UPDATE` (`lines 551–557`) from `PARTITION BY "phase_id"` to `PARTITION BY "run_id", "phase_id"` in both `first_value` and `row_number`, preserving independent top-level phase Briefs across Runs (while still grouping run-less drafts in the same `phase_id`).
    - Replaced Run-agnostic `projects_briefs_phase_root_key("phase_id")` (`lines 839–842`) with two partial unique indexes:
      - `projects_briefs_phase_root_key` on `("run_id", "phase_id") WHERE "run_id" IS NOT NULL AND "phase_id" IS NOT NULL AND "parent_brief_id" IS NULL`
      - `projects_briefs_phase_draft_root_key` on `("phase_id") WHERE "run_id" IS NULL AND "phase_id" IS NOT NULL AND "parent_brief_id" IS NULL`
  - `apps/api/prisma/schema/delivery.prisma`: Documented the `(run_id, phase_id)` and run-less draft partial unique indexes on `model Brief` (matching `plans.prisma`'s persistent `PlanPhase` model).
  - `apps/api/src/modules/delivery/delivery.phase-service.ts`: Updated `selectCurrentBrief` comment to match one top-level Brief per `(run_id, phase_id)`.
- **Tests that prove it:**
  - `apps/api/src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` — `"partitions top-level Brief cleanup by (run_id, phase_id) and indexes roots per (run_id, phase_id) so multiple Runs can target a PlanPhase (Blocker 2)"`.
  - `apps/api/src/modules/delivery/__tests__/delivery.phase-service.test.ts` (9/9 passed, including multi-Run `"is the newest top-level brief across runs"`).
  - `pnpm check:database` (0 new violations) and `prisma validate` (valid).

#### Blocker 3. Project-key resolution (`PROJ`) broken in `projects.service.retrieve` for MCP and API worker authorization — **Fixed**
- **Changes:**
  - `apps/api/src/modules/projects/projects.service.ts`: Added and exported `resolveProjectRow(tenantId, projectIdOrKey)` (resolving by `id` via `repository.retrieve` and by `key` via `resolveProject`, matching `resolveProject`'s lookup semantics) and used it in `retrieve` so both `GET /projects/:projectId` and `matchesGrantedProject` resolve opaque IDs (`prj_...`) and project keys (`PROJ`).
- **Tests that prove it:**
  - `apps/api/src/modules/projects/__tests__/projects.test.ts` — `"retrieves projects by opaque id or project key through the real service (Blocker 3)"`.
  - `apps/api/src/modules/delivery/__tests__/delivery.worker-project-key.test.ts` — `"authorizes granted project key PROJ and denies foreign key OTHER without a mock accepting PROJ"` (wires real `authorizeWorkerRequest` to real `projects.service.retrieve` with strict `retrieve`-by-id / `retrieveByKey`-by-key repository mocks, testing `/projects/:projectId`, `/projects/:projectId/statements`, and `/glossary-terms?project=PROJ`).

---

### Should Fix

#### Should fix 1. `glossary.routes.ts` write guard enforces Team READ access instead of Team EDIT access — **Fixed**
- **Changes:**
  - `apps/api/src/modules/docs/docs-team-authorization.ts`: Exported `EDITABLE_DOCS_PROJECT_IDS`; updated `organizationDocsTeamAuthorization()` so on non-GET requests it evaluates `canEditTeamIssue` in addition to `canReadTeamIssue` and stores `EDITABLE_DOCS_PROJECT_IDS` in `res.locals`.
  - `apps/api/src/modules/software/knowledge.actor.ts`: Added `editableProjectIds?: ReadonlySet<string> | null` to `KnowledgeActor`, wired through `actorFromRequest`, and rejected writes in `canWriteProject` with `projects/forbidden` when `actor.editableProjectIds` does not include `project.id`.
  - `apps/api/src/modules/glossary/glossary.controller.ts`: Passed both `READABLE_DOCS_PROJECT_IDS` and `EDITABLE_DOCS_PROJECT_IDS` into `actorFromRequest`.
- **Tests that prove it:**
  - `apps/api/src/modules/docs/__tests__/docs-team-authorization.test.ts` — `"populates editableDocsProjectIds using canEditTeamIssue on organization-level writes (Should fix 1)"`.
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"enforces Team EDIT access on glossary and knowledge-source writes under Team enforcement (Should fix 1)"`.

#### Should fix 2. Sibling session-accessible routes in `docs` and `projects` bypass `Project.visibility = 'private'` — **Fixed**
- **Changes:**
  - `apps/api/src/modules/docs/docs.approval.ts` & `apps/api/src/modules/docs/docs.controller.ts`: Passed `actorFromRequest(req, res)` into `approve`, enforced `canWriteProject` on the resolved project (404 non-member, 403 viewer), and passed `{ actor: knowledgeActor }` into `retrieveDetail`.
  - `apps/api/src/modules/docs/docs.archive.ts` & `apps/api/src/modules/docs/docs.controller.ts`: Passed `actorFromRequest(req, res)` into `archivePages`, `restorePages`, and `deletePages`, enforcing `canWriteProject` in `authorizeAndResolveProject`.
  - `apps/api/src/modules/docs/docs.controller.ts`, `apps/api/src/modules/software/software.system-map.ts`, `apps/api/src/modules/software/software.repository.ts`: Passed actor into `systemMap` (resolving actor-bearing service requests fail-closed via `loadCoreTeamPeople`), computed `hiddenProjectIds`, and passed `excludeIds` to `listSystemMapProjects` without clobbering `restrictTo`.
  - `apps/api/src/modules/projects/projects.controller.ts`: Upgraded `ownedProject` to resolve the project row and enforce `canReadProject` (reads) or `canWriteProject` (writes) across `overview`, `runsRollup`, `verificationRollup`, `progress`, `progressDrilldown`, `progressHistory`, `listLabels`, and `setLabels`.
  - `apps/api/src/modules/projects/project-dependencies.controller.ts` & `apps/api/src/modules/projects/project-dependencies.service.ts`: Enforced `canReadProject` on `listDependencies`, `canWriteProject` on `addDependency`/`removeDependency`, and `canReadProject` on `blockerProject` during `addDependency`.
  - `apps/api/src/modules/projects/project-reads.controller.ts`: Enforced `canReadProject` in `scopedProject` across `activityUnion`, `docsReadiness`, and `docsPageProvenance`.
- **Tests that prove it:**
  - `apps/api/src/modules/docs/__tests__/docs.approval.routes.test.ts` — `"hides private-project approval from non-members (404), blocks viewers (403), and passes actor to retrieveDetail (Should fix 2)"`.
  - `apps/api/src/modules/docs/__tests__/docs.archive.test.ts` — `"refuses archive, restore, and delete on private projects for non-members (404) and viewers (403) (Should fix 2)"`.
  - `apps/api/src/modules/software/__tests__/software.system-map.test.ts` — `"excludes private projects for a non-member person actor (Should fix 2)"`.
  - `apps/api/src/modules/projects/__tests__/project-reads.routes.test.ts` — `"hides private-project activity-union, docs-readiness, and docs-provenance from non-members (Should fix 2)"`.
  - `apps/api/src/modules/projects/__tests__/projects.visibility.routes.test.ts` — `"returns 404 for a non-member across all sibling read and write routes"` and `"allows viewer members on reads (200) and blocks them on writes (403), while members can write"` (covers all 11 sibling `projects.routes.ts` endpoints including private blocker linking).

#### Should fix 3. Agent can rewrite a person-reviewed `BehaviourChange` without clearing `reviewedByUserId` / `reviewedAt` (D02) — **Fixed**
- **Changes:**
  - `apps/api/src/modules/behaviour/behaviour.service.ts`: In `updateBehaviourChange`, detects substantive edits (`category`, `summary`, `before`, `after`, `risk`, `pullRequest`, `commit`, `issueId`, `entityId`, `statementId`); when `current.reviewedAt !== null && contentChanged`, enforces `requirePerson(actor)` (blocking workers/service callers) and clears `reviewedByUserId: null, reviewedAt: null` (restoring `needsReview: true` when `patch.needsReview === undefined`) unless `patch.reviewed` is explicitly set in the same person request.
- **Test that proves it:**
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"protects person-reviewed BehaviourChange from agent rewrites and clears review on person substantive edits (Should fix 3)"`.

#### Should fix 4. Unguarded MCP tools in `software-tools.ts`, existence oracle in `glossary_term.get`/`update`, and `knowledge_source.*` policy & grant scoping — **Fixed**
- **Changes:**
  - `mcp/src/tool-policy.ts`: Tightened `knowledge_source.list` and `knowledge_source.get` from `read('software.manage')` to `orchestratorRead('software.manage')`.
  - `mcp/src/knowledge-tools.ts`:
    - Exported `authorizeProjectRef` (supporting `'software.read' | 'software_change.propose' | 'run.read' | 'software.manage'` and optional `{ runId }`).
    - Made `glossary_term.get` and `glossary_term.update` return the same `projects/glossary-term-not-found` error for foreign-project terms as for nonexistent IDs, eliminating the 404-vs-403 existence oracle.
    - Added `grantedRepositoryIds(client, config)` using `client.delivery.repositories.listByProject` when `config.principal?.grant.projectId` is present; enforced orchestrator-only access and `grant.projectId` repository scoping across `knowledge_source.list`, `knowledge_source.get` (returning `projects/knowledge-source-not-found` for out-of-scope repos), and `knowledge_source.update`.
  - `mcp/src/software-tools.ts`: Guarded `software_entity.list`, `software_entity.get`, `context.docs` (`software.read`), and `change_tour.get` (`run.read` + optional `runId`) with `authorizeProjectRef` before making API reads.
  - `mcp/src/gateway/security.test.ts`: Added `delivery.repositories.listByProject` stub for the orchestrator principal's granted project (`prj_1` -> `repo_1`) to verify the new `grant.projectId` check.
- **Tests that prove it:**
  - `mcp/src/software-tools.test.ts` — `"denies cross-project reads for a worker principal on software_entity.list, software_entity.get, context.docs, and change_tour.get with zero API calls (Should fix 4)"`.
  - `mcp/src/knowledge-tools.test.ts` — `"closes glossary_term.get/update existence oracle for workers (Should fix 4)"` and `"enforces grant.projectId and orchestrator policy on knowledge_source.* (Should fix 4)"`.
  - `mcp/src/gateway/security.test.ts` (44/44 passed).

#### Should fix 5. 117 TypeScript errors in `@876/projects-mcp` and 1 SDK fixture error — **Fixed**
- **Changes:**
  - `sdk/src/resources/knowledge.ts`: Changed `get` and `send` generics from `<S extends z.ZodTypeAny>(..., schema: S)` to `<T>(..., schema: z.ZodType<T>)` matching `sdk/src/request.ts`.
  - `sdk/src/resources/projects.test.ts`: Added `visibility: 'organization'` to `sampleProject`.
  - `mcp/src/format.test.ts`: Added `visibility: 'organization'` to the `project` fixture.
  - `mcp/src/gateway/security.test.ts`: Typed the `reader` principal fixture cast at line 1178 consistently with line 1320.
  - `mcp/src/knowledge-tools.test.ts`: Replaced invalid enum literals (`'standard'` -> `'documented'`, `'verified'` -> `'confirmed'`) and removed excess non-schema properties (`tenantId`, `slug`, `createdByUserId`, `createdByExecutionId`) from the `software.list` mock entity fixture.
- **Verification that proves it:**
  - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` — exit `0`, **0 errors**.
  - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` — exit `0`, **0 errors** (down from 117).
  - All 4 affected test suites (`sdk/src/resources/projects.test.ts`, `mcp/src/format.test.ts`, `mcp/src/gateway/security.test.ts`, `mcp/src/knowledge-tools.test.ts`) pass with exit `0`.

#### Should fix 6. `entityUnderstanding` does not filter Team-restricted projects and does not scope `docsPage` to `projectId` — **Fixed**
- **Changes:**
  - `apps/api/src/modules/software/software.routes.ts`: Mounted `organizationDocsTeamAuthorization()` alongside `docsTeamAuthorization()` on `GET /:entityRef/understanding`.
  - `apps/api/src/modules/software/knowledge.controller.ts`: Passed `READABLE_DOCS_PROJECT_IDS` into `actorFromRequest` in `understanding`.
  - `apps/api/src/modules/software/knowledge.understanding.ts`: Added `projectId: scope.projectId` to the `prisma.docsPage.findMany` `where` clause.
- **Test that proves it:**
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"filters Team-restricted projects in entityUnderstanding and scopes docsPage to the project (Should fix 6)"`.

#### Should fix 7. `ON DELETE CASCADE` on `projects_glossary_terms.knowledge_source_id` wipes Git-sourced glossary terms on Repository deletion — **Fixed**
- **Changes:**
  - `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql`:
    - Replaced `ON DELETE CASCADE` on `projects_glossary_terms_tenant_id_knowledge_source_id_fkey` with `ON DELETE SET NULL ("knowledge_source_id") ON UPDATE CASCADE`.
    - Added `projects_detach_glossary_terms_on_knowledge_source_delete()` and `BEFORE DELETE ON "projects_knowledge_sources"` trigger `projects_knowledge_sources_detach_glossary_terms_trigger` converting Git-sourced terms to `"source" = 'manual', "knowledge_source_id" = NULL` before deletion so terms and revision history survive repository removal while maintaining `projects_glossary_terms_source_check`.
  - `apps/api/prisma/schema/knowledge.prisma`: Updated `GlossaryTerm.knowledgeSource` relation from `onDelete: Cascade` to `onDelete: SetNull`.
- **Tests that prove it:**
  - `apps/api/src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` — `"detaches Git-sourced glossary terms to manual terms on KnowledgeSource/Repository deletion instead of cascading deletion (Should fix 7)"` and updated composite-FK check.
  - `pnpm check:database` (exit `0`) and `prisma validate` (exit `0`).

#### Should fix 8. Two failing tests in `mcp/src/agent-session-tools.test.ts` (`.876/project.json` assumption & `WORKER_INSTRUCTIONS` word budget) — **Fixed**
- **Changes:**
  - `mcp/src/agent-session-tools.test.ts`: Stubbed `process.cwd()` to a fresh empty temporary directory (restored and deleted in `finally`) inside `"returns execution and run identifiers in session start text"`; `.876/project.json` was left untouched.
  - `sdk/src/guidance/agent-instructions.ts`: Tightened wording in `WORKER_INSTRUCTIONS` from 493 words to **463 words** (<= 480 budget) while retaining every rule and requirement.
- **Tests that prove it:**
  - `mcp/src/agent-session-tools.test.ts` — **29/29 passed** (exit `0`, including lines 337 and 817).
  - `mcp/src/vocabulary-instructions.test.ts` (2/2), `sdk/src/guidance/agent-instructions.test.ts` (7/7), `sdk/src/guidance/seed-cards.test.ts` (16/16) — all passed (exit `0`).

---

### Nits (In Scope)

#### Nit 1. No-op PATCH on agreed glossary term bumps revision — **Fixed**
- **Changes:**
  - `apps/api/src/modules/glossary/glossary.service.ts`: Short-circuited `updateTerm` before `$transaction` when none of `term`, `definition`, `avoid`, or `status` changed, returning the current term without incrementing `revision` or inserting a `GlossaryTermRevision` row.
- **Test that proves it:**
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"short-circuits no-op PATCH on agreed glossary term and rejects upsertSetting expectedRevision on initial create (Nits)"`.

#### Nit 2. `upsertSetting` ignores `expectedRevision` on initial create — **Fixed**
- **Changes:**
  - `apps/api/src/modules/software/knowledge.parts.ts`: Changed the revision check in `upsertSetting` to `if (input.expectedRevision !== undefined && (!current || current.revision !== input.expectedRevision)) return { error: getError('projects/knowledge-conflict') }` so supplying `expectedRevision` when no setting exists returns `409 projects/knowledge-conflict`.
- **Test that proves it:**
  - `apps/api/src/modules/software/knowledge.auth.routes.test.ts` — `"short-circuits no-op PATCH on agreed glossary term and rejects upsertSetting expectedRevision on initial create (Nits)"`.

---

## Verification Commands & Observed Results

All commands ran sequentially (one scoped suite at a time, `--maxWorkers=1`, no dev server, no database, no migration executed).

| Command | Exit | Observed Result |
| --- | --- | --- |
| `pnpm check:database` | `0` | PASS — `check:database: ok (645 known violations in the baseline).` |
| `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema` | `0` | PASS — valid (6 PG15+ composite `SetNull` advisory warnings) |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/software/knowledge.auth.routes.test.ts` | `0` | PASS — 1 file, 14/14 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/issues/__tests__/issue-team-authorization.test.ts` | `0` | PASS — 1 file, 8/8 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs-team-authorization.test.ts` | `0` | PASS — 1 file, 6/6 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs.approval.routes.test.ts` | `0` | PASS — 1 file, 7/7 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs.archive.test.ts` | `0` | PASS — 1 file, 12/12 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs.reads.routes.test.ts` | `0` | PASS — 1 file, 21/21 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/software/__tests__/software.system-map.test.ts` | `0` | PASS — 1 file, 6/6 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` | `0` | PASS — 1 file, 5/5 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.phase-service.test.ts` | `0` | PASS — 1 file, 9/9 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.worker-project-key.test.ts` | `0` | PASS — 1 file, 1/1 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` | `0` | PASS — 1 file, 30/30 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/projects.test.ts` | `0` | PASS — 1 file, 20/20 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/project-reads.routes.test.ts` | `0` | PASS — 1 file, 38/38 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/projects.visibility.routes.test.ts` | `0` | PASS — 1 file, 2/2 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/knowledge-tools.test.ts` | `0` | PASS — 1 file, 7/7 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/software-tools.test.ts` | `0` | PASS — 1 file, 3/3 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/agent-session-tools.test.ts` | `0` | PASS — 1 file, 29/29 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/vocabulary-instructions.test.ts` | `0` | PASS — 1 file, 2/2 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/format.test.ts` | `0` | PASS — 1 file, 29/29 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/security.test.ts` | `0` | PASS — 1 file, 44/44 passed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/resources/projects.test.ts` | `0` | PASS — 1 file, 12/12 passed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/guidance/agent-instructions.test.ts` | `0` | PASS — 1 file, 7/7 passed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/guidance/seed-cards.test.ts` | `0` | PASS — 1 file, 16/16 passed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` | `0` | PASS — 0 errors |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` | `0` | PASS — 0 errors (down from 117) |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api typecheck` | `2` | 252 total errors (exact pre-branch PROJ-162 baseline; 0 new errors in any added file, new test file, or modified production file; only 2 pre-existing untouched lines in modified test files: `docs.approval.routes.test.ts:67` and `software.system-map.test.ts:76`) |

---

## What I Did Not Do

- **No database or migration execution:** Did not run `prisma migrate`, `prisma generate`, or DB-gated integration suites (`knowledge.integration.test.ts`, `delivery.decision-migration.integration.test.ts`) against any real database (prohibited by brief).
- **No git write operations, builds, installs, or dev servers:** Did not commit, push, switch branches, stash, reset, install packages, run production builds (`sdk`/`mcp`/`api`/Next.js), or start any dev server. `.876/project.json` was not modified.
- **Out-of-scope nits left untouched:** Did not edit the out-of-scope nits listed in `review-phase3-fixes.md` (minor `brief_fold` `closed_at`/`updated_at` edge case, detached child `reportedRole` update in `mcp/src/gateway/session.ts`, or carried-over Finding 13 items) because the brief scoped work strictly to Blockers 1–3, Should fix 1–8, and the two named nits.
- **Unrun suites / checks:** Did not run full workspace test suites, `@876/agent-runtime` typecheck, Next.js build/typecheck, or ESLint/Prettier across the repository (kept to scoped suites and package typechecks for changed packages).
- **`docs.check` workflow:** Attempted `projects_workflow(name: "docs.check")` with the 47 changed code/schema/test paths; without `project` it returned `projects/invalid-request` (`PROJECTS_PROJECT_ID` unset), and with `project: "PROJ"` it returned `You may not check docs: project is outside the authorized scope` (the live server lacks our Blocker 3 key-resolution fix and the delegated worker credential cannot query `Project` to look up the opaque project ID). Deferred `docs.check` to the orchestrator.
