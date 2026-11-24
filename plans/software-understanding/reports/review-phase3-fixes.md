# Second Review: Phase 3 Review Fixes (`HEAD~1..HEAD`, commit `d6c318e6`)

Code-first review of `git diff HEAD~1..HEAD` (46 files, +3,219 / -490 on `feature/software-understanding`) and `5cec5894..HEAD` routers, MCP operations, migration SQL, and test diffs against `plans/software-understanding/reports/review-phase3.md` and `plans/software-understanding/reports/fix-phase3-review-report.md`, followed by sequential `--maxWorkers=1` test, schema, and typecheck runs.

## Verdict

**Do not merge yet — 3 Blockers remain.** The fix commit genuinely closed original Blockers 2, 3, 4 (for `docs.reads.ts`), and 5, as well as Findings 7, 8, 9 (for statements/terms/settings/examples), 11, 12, 13 (in-scope items), and 14. However, code inspection uncovered **3 remaining Blockers**:
1. Mounting `docsTeamAuthorization()` / `organizationDocsTeamAuthorization()` breaks **every service key without an actor and every delegated worker (`pjdt_`)** on all 27 new routes with `503 projects/identity-unavailable` whenever `projects_team_access_enforcement` is enabled.
2. `migration.sql:551-557` and `:839-840` still reparent Run 2's top-level phase Brief under Run 1's Brief (`PARTITION BY "phase_id"` without `run_id`) and create a Run-agnostic unique index `projects_briefs_phase_root_key("phase_id")`, breaking multi-Run retries on any `PlanPhase`.
3. The Finding 10 project-key fix (`authorizeProjectRef` in `mcp/src/knowledge-tools.ts` and `matchesGrantedProject` in `delivery.worker-authorization.ts`) calls `projects.service.retrieve`, which looks up only by `id` (never `key`), so project keys like `PROJ` still fail for delegated workers against the real API.

---

## Original Blockers 1–6 Verification Summary

| Original Blocker | Status | Notes |
| --- | --- | --- |
| 1. Route permissions, Team policy, project role | **Partially fixed** | Route `permission`/`anyPermission` (`projects.view`/`docs.maintain`) and `canWriteProject` (non-member 404, `viewer` 403) are enforced. **Regressed** for service keys without an actor and workers when Team enforcement is on (Blocker 1 below); `glossary.routes.ts` write guard only checks Team read access (Should fix 1). |
| 2. Cross-project Issue/Decision links & `entityUnderstanding` | **Fixed** | `checkLinks` (`knowledge.statements.ts:174-204`), `links` (`behaviour.service.ts:68-78`), and `entityUnderstanding` (`knowledge.understanding.ts:49-57,86-97,146-159`) scope issues, decisions, and relations to the project / non-hidden projects (`Issue.projectId` and `Decision.projectId` are nullable in Prisma). Minor Team-visibility gap on `understanding` (Should fix 6). |
| 3. Worker scoping & private projects on Glossary / Knowledge Sources | **Fixed (API & MCP policy)** | `canReadProject`/`hiddenProjectIds` (`knowledge.actor.ts:98,198-204`), `glossary.service.ts:70-88,282-654`, `delivery.worker-authorization.ts:854-927`, and `mcp/src/tool-policy.ts:256-261` close worker org-wide glossary reads and repo/source leaks. |
| 4. Private-project filtering unwired in `docs.controller.ts` | **Fixed for `docs.reads.ts`** | All 7 read handlers in `docs.controller.ts:293-451` now pass `actorFromRequest(req, res)` and `docs.reads.ts:447-455` resolves scope before `includePending`. Sibling session-accessible routes in `docs` and `projects` still ignore `visibility === 'private'` (Should fix 2). |
| 5. `ON DELETE NO ACTION` on 5 composite FKs | **Fixed** | Zero `ON DELETE NO ACTION` remain (`migration.sql:687,699,702,768,777`); PG15+ column-specific `ON DELETE SET NULL (...)`, `ON DELETE CASCADE` on `GlossaryTerm.knowledgeSource`, and `BEFORE DELETE ON projects_issues` trigger (`:865-879`) close all 5 `23503`/check-violation crashes. Note potential data loss on repo delete (Should fix 7). |
| 6. Destructive `brief_fold` across Runs, dropped continuation notes, `canceled` Briefs | **Partially fixed** | `brief_fold` (`:348-372`) is Run-scoped, continuation notes are kept for non-folded successors (`:402-416`), `status`/`updated_at` advance (`:425-442`), and `canceled`/`cancelled` map to `failed` (`:563-565`). **Still broken** by Run-agnostic reparenting + unique index at `:551-557,839-840` (Blocker 2 below). |

---

## Blockers

### 1. All 27 new Phase 3 routes return `503 projects/identity-unavailable` for service keys without an actor and for delegated workers (`pjdt_`) when `projects_team_access_enforcement` is enabled
- **Where:**
  - `apps/api/src/modules/software/knowledge.routes.ts:15,22`
  - `apps/api/src/modules/behaviour/behaviour.routes.ts:15,22`
  - `apps/api/src/modules/glossary/glossary.routes.ts:15,22`
  - `apps/api/src/modules/software/software.routes.ts:59`
  - `apps/api/src/modules/docs/docs-team-authorization.ts:18-59,68-113`
  - `apps/api/src/modules/issues/issue-team-authorization.ts:66-92`
  - `apps/api/src/http/authority.ts:4-8`
- **Failure scenario:** All 27 routes mount `docsTeamAuthorization()` or `organizationDocsTeamAuthorization()` after `requireInternalKeyOrSession(...)`. Both middlewares call `resolveIssueTeamIdentity(req, res)`. When an organization has the `projects_team_access_enforcement` flag enabled:
  1. A **service key without an actor** (MCP, CLI, collectors, sync — `res.locals.projectsAuth = { userId: null, role: 'service' }`, no `x-actor-membership-id`) OR a **delegated worker** (`Authorization: Bearer pjdt_...`, `res.locals.projectsAuth = { userId: null, role: 'worker' }`) passes `requireInternalKeyOrSession`.
  2. In `resolveIssueTeamIdentity` (`issue-team-authorization.ts:70`), `isOperatorRead(req, res)` returns `false` (it only returns `true` for `role === 'operator-read'`).
  3. `getSessionPrincipal(res)` is `null`, so line `:81-83` filters `people` by `person.membershipId === req.header('x-actor-membership-id')` (`undefined`), matching 0 people.
  4. Line `:84-85` throws `SessionIdentityUnavailable`, caught by `docs-team-authorization.ts:52-53,115-116`, returning **`503 projects/identity-unavailable`** on every GET/POST/PATCH/PUT to statements, examples, settings, lifecycles, behaviour changes, glossary terms, knowledge sources, and entity understanding.
  5. `knowledge.auth.routes.test.ts:457` did not catch this because `mocks.resolveTeamFlags` was stubbed to `new Set()`.

### 2. `migration.sql` still reparents Run 2's top-level phase Brief under Run 1 and forbids multiple Runs on the same `PlanPhase`
- **Where:**
  - `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql:551-557,839-840`
  - Contradicts `apps/api/prisma/schema/plans.prisma:129-130`, `apps/api/src/modules/delivery/delivery.phase-service.ts:27-40`, and `apps/api/src/modules/delivery/__tests__/delivery.phase-service.test.ts:171-183`
- **Failure scenario:** Blocker 6's fix scoped `brief_fold` (`migration.sql:358,367`) to `run_id` so Run 2's Brief `B2` for `PlanPhase P1` is no longer folded into Run 1's Brief `B1`. However:
  1. At `:552-557`, the cleanup `UPDATE` partitions only by `"phase_id"` (`PARTITION BY "phase_id" ORDER BY "created_at", "id"`), **without `"run_id"`**. Any surviving top-level Brief `B2` in Run 2 for the same phase has its `parent_brief_id` silently rewritten to Run 1's `B1.id` — creating a cross-Run `parent_brief_id` link.
  2. Because `selectCurrentBrief` (`delivery.phase-service.ts:34`) excludes Briefs with `parentBriefId !== null`, Run 2's `B2` disappears from current-Brief selection and `B1` (from old Run 1) is returned instead.
  3. At `:839-840`, `CREATE UNIQUE INDEX "projects_briefs_phase_root_key" ON "projects_briefs"("phase_id") WHERE "phase_id" IS NOT NULL AND "parent_brief_id" IS NULL;` permanently prevents creating a top-level Brief for `PlanPhase P1` in any subsequent retry/takeover Run (`23505` unique violation on `createBrief` in `delivery.repository.ts:865`), contradicting both the comment at `migration.sql:344` ("One Brief per phase within a Run") and `delivery.phase-service.test.ts:171-183` ("is the newest top-level brief across runs").

### 3. Finding 10 project-key resolution (`PROJ`) is broken against the real API in both MCP and API worker authorization
- **Where:**
  - `mcp/src/knowledge-tools.ts:46-76` (`authorizeProjectRef`)
  - `apps/api/src/modules/delivery/delivery.worker-authorization.ts:119-128` (`matchesGrantedProject`)
  - `apps/api/src/modules/projects/projects.service.ts:484-492` (`retrieve`) vs `:228-238` (`resolveProject`)
  - `apps/api/src/modules/projects/projects.repository.ts:93-99` (`retrieve`)
- **Failure scenario:**
  1. A delegated worker granted `prj_1` (key `PROJ`) invokes any project-scoped MCP knowledge tool with `projectId: "PROJ"` (or `glossary_term.list`/`create` with `project: "PROJ"`).
  2. `authorizeProjectRef` (`mcp/src/knowledge-tools.ts:59-68`) calls `client.projects.retrieve(org, 'PROJ')` -> `GET /v1/organizations/:org/projects/PROJ` (`sdk/src/resources/projects.ts:115-129`).
  3. On the API, `GET /projects/:projectId` first runs `matchesGrantedProject` (`delivery.worker-authorization.ts:119-128`), which calls `projects.service.retrieve(org, 'PROJ')`, and the route handler (`projects.controller.ts:77-85`) also calls `projects.service.retrieve(org, 'PROJ')`.
  4. `projects.service.retrieve` calls `projects.repository.retrieve(tenantId, 'PROJ')`, which queries `prisma.project.findFirst({ where: { tenantId, id: 'PROJ' } })` — matching **`id` only, never `key`** (unlike `projects.service.resolveProject`).
  5. Result: the worker gets `403 projects/forbidden` (from `matchesGrantedProject`) or `404 projects/project-not-found` (on service-key MCP) whenever passing a valid project key to MCP tools OR directly to HTTP routes (`GET /projects/PROJ/statements`, `GET /glossary-terms?project=PROJ`, etc.). `mcp/src/knowledge-tools.test.ts:456-461` masked this by mocking `operator.projects.retrieve` to accept `'PROJ'`.

---

## Should fix

### 1. `glossary.routes.ts` write guard enforces Team READ access instead of Team EDIT access
- **Where:** `apps/api/src/modules/glossary/glossary.routes.ts:17-30`, `apps/api/src/modules/docs/docs-team-authorization.ts:68-113`
- **Failure scenario:** `createGlossaryRouter()` mounts `organizationDocsTeamAuthorization()` on `writeGuard` (`POST /glossary-terms`, `PATCH /glossary-terms/:id`, `PUT /knowledge-sources`). `organizationDocsTeamAuthorization()` only evaluates `canReadTeamIssue` (`docs-team-authorization.ts:102`) and populates `READABLE_DOCS_PROJECT_IDS`. Under `projects_team_access_enforcement`, a signed-in user with org `docs.maintain` who has Team read-only (non-edit) access to an `organization`-visibility project passes `organizationDocsTeamAuthorization()` and `canWriteProject` (no `ProjectMember` `viewer` row), allowing them to mutate that project's glossary terms and knowledge sources despite Team edit denial.

### 2. Sibling session-accessible routes in `docs` and `projects` still bypass `Project.visibility = 'private'`
- **Where:**
  - `apps/api/src/modules/docs/docs.routes.ts:14-26`, `apps/api/src/modules/docs/docs.approval.ts:10-44`, `apps/api/src/modules/docs/docs.archive.ts:17-122`
  - `apps/api/src/modules/projects/projects.routes.ts:56-143`, `apps/api/src/modules/projects/projects.controller.ts:152-328`
  - `apps/api/src/modules/projects/project-reads.routes.ts:22-45`, `apps/api/src/modules/projects/project-reads.controller.ts:102-157`
  - `apps/api/src/modules/docs/docs.controller.ts:516-530`, `apps/api/src/modules/software/software.repository.ts:1145-1158` (`GET /docs/system-map`)
- **Failure scenario:** Phase 3 introduced `Project.visibility = 'private'`, and `GET /projects/:id` and `docs.reads.ts` now return `404` to non-members. However, these sibling session-accessible routes never check `canReadProject`/`canWriteProject`:
  - A signed-in non-member with `docs.maintain` can call `POST /projects/:privateId/docs/pages/:pageRef/approve`, `/pages/archive`, `/pages/restore`, and `/pages/delete` to mutate or permanently delete private-project docs (and `approvePage` returns `retrieveDetail` with no `actor`, leaking the private page's content).
  - A signed-in non-member with `projects.view` (or `projects.edit`) receives `404` on `GET /projects/:privateId`, yet receives `200` on `GET /projects/:privateId/overview`, `/runs`, `/verification`, `/progress`, `/progress/history`, `/progress/:dimension`, `/labels`, `/dependencies`, `/activity-union`, `/docs-readiness`, and `/docs-provenance/:pageId`, and can mutate `/labels` and `/dependencies`.

### 3. An agent can rewrite a person-reviewed `BehaviourChange` without clearing `reviewedByUserId` / `reviewedAt` (D02)
- **Where:** `apps/api/src/modules/behaviour/behaviour.service.ts:140-215`
- **Failure scenario:** `updateBehaviourChange` only calls `requirePerson(actor)` when `patch.reviewed !== undefined || patch.surprised !== undefined` (`:155-158`). After a person reviews a `BehaviourChange` (`reviewedAt !== null`, `reviewedByUserId = 'usr_1'`, `needsReview = false`), a delegated worker or service caller can `PATCH /behaviour-changes/:id` with `{ summary, before, after, category, risk }`, altering the substance of the change while leaving the person's review attestation intact (inconsistent with `updateStatement` clearing `reviewedAt` and `updateExample` refusing edits on confirmed examples).

### 4. Unguarded MCP tools in `mcp/src/software-tools.ts` (including Phase 3-modified `context.docs`) and existence oracle in `glossary_term.get`/`update`
- **Where:**
  - `mcp/src/software-tools.ts:85-101` (`software_entity.list`), `:115-127` (`software_entity.get`), `:165-311` (`context.docs`, modified in `5cec5894..HEAD` to query `client.knowledge.statements.list` and `client.knowledge.glossaryTerms.list`), `:511-530` (`change_tour.get`)
  - `mcp/src/knowledge-tools.ts:810-823` (`glossary_term.get`), `:896-917` (`glossary_term.update`), `:1126,1159,1190` (`knowledge_source.*`)
  - `mcp/src/tool-policy.ts:256-257` (`knowledge_source.list`/`get` use `read('software.manage')` rather than `orchestratorRead('software.manage')`, relying on `ROLE_CAPABILITIES` alone)
- **Failure scenario:** Every one of the 26 new operations in `mcp/src/knowledge-tools.ts` is present in `MCP_TOOL_POLICY` and `OPERATION_CATALOG` and checks capability/project scope in its handler. However, `context.docs` (extended in Phase 3 to fetch agreed statements and glossary terms) — as well as pre-existing `software_entity.list`, `software_entity.get`, and `change_tour.get` — never calls `requireReadCapability(config, 'software.read', { projectId })` in the handler. When MCP runs with a service key + `config.principal` (rather than a `pjdt_` token enforced by the API), a worker granted Project A can pass `projectId: 'prj_B'` to `context.docs` and read Project B's entities, agreed statements, and glossary terms. Under the same service-key + `config.principal` setup, `glossary_term.get` and `glossary_term.update` fetch `glossaryTerms.retrieve(org, args.id)` before checking `projectId` against the worker's grant, creating a 404-vs-403 existence oracle on foreign/private glossary term IDs; and `knowledge_source.list`/`get`/`update` do not enforce `grant.projectId` in MCP.

### 5. 117 TypeScript errors in `@876/projects-mcp` introduced in `5cec5894..HEAD` (including 6 exposed by `HEAD~1..HEAD`)
- **Where:**
  - `sdk/src/resources/knowledge.ts:53,59` (`<S extends z.ZodTypeAny>` widens `request()` return types to `unknown` under Zod v4)
  - `mcp/src/knowledge-tools.ts` (107 `TS18046`/`TS7006` errors)
  - `mcp/src/software-tools.ts:199,267,285,297` (6 `TS2339`/`TS7006` errors exposed when `HEAD~1..HEAD` removed optional chaining)
  - `mcp/src/format.test.ts:334` (missing required `visibility` on `Project` fixture after `sdk/src/types.ts` change)
  - `mcp/src/gateway/security.test.ts:1169` (`Type '"reader"' is not assignable to type '"worker" | "orchestrator"'`)
  - `mcp/src/knowledge-tools.test.ts:561,566` (`'standard'` and `'verified'` invalid enum literals)
- **Failure scenario:** `fix-phase3-review-report.md:173` describes these as pre-existing, but all 117 errors in `pnpm --filter @876/projects-mcp typecheck` were introduced by `5cec5894..HEAD` (and `@876/projects` SDK has 1 matching error in `sdk/src/resources/projects.test.ts:16` for missing `visibility`). Fix `get`/`send` generics in `sdk/src/resources/knowledge.ts` (e.g. `<T>(..., schema: z.ZodType<T>)` matching `sdk/src/request.ts`) and the 3 test fixture typings to restore a clean MCP typecheck.

### 6. `entityUnderstanding` does not filter Team-restricted projects on cross-project relations/decisions/issues
- **Where:** `apps/api/src/modules/software/software.routes.ts:53-62`, `apps/api/src/modules/software/knowledge.controller.ts:249-260`, `apps/api/src/modules/software/knowledge.understanding.ts:49-57,112-117`
- **Failure scenario:** `GET /projects/:projectId/software-entities/:entityRef/understanding` mounts `docsTeamAuthorization()` (single-project check; does not populate `READABLE_DOCS_PROJECT_IDS`), so `hiddenProjectIds(tenantId, actor)` only filters `visibility === 'private'` projects and can expose cross-project relations, decisions, or issues from an `organization`-visibility project restricted by Team access. Separately, `:112-117` queries `docsPage` by `{ tenantId, entityId: entity.id, archivedAt: null }` without `projectId: scope.projectId`.

### 7. `ON DELETE CASCADE` on `projects_glossary_terms.knowledge_source_id` permanently wipes Git-sourced glossary terms on Repository deletion
- **Where:** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql:777,904-905`, `apps/api/prisma/schema/knowledge.prisma:254,286`
- **Failure scenario:** Deleting a `Repository` cascades to `projects_knowledge_sources` (`:789`), which now cascades (`ON DELETE CASCADE`) to `projects_glossary_terms` (`:777`) and `projects_glossary_term_revisions` (`:783`). Any Git-sourced `GlossaryTerm` — including org-shared (`project_id IS NULL`) or person-agreed terms — and its full revision history are silently deleted. If terms should survive repository removal (matching `knowledge.prisma:286`'s "a missing file keeps the record" philosophy), replace `ON DELETE CASCADE` with `ON DELETE SET NULL ("knowledge_source_id")` plus a `BEFORE DELETE ON "projects_knowledge_sources"` trigger setting `source = 'manual', knowledge_source_id = NULL` (mirroring the `projects_issues` trigger at `:865-879`).

### 8. Two failing tests in `mcp/src/agent-session-tools.test.ts` (27/29 pass)
- **Where:** `mcp/src/agent-session-tools.test.ts:343` and `:813`
- **Failure scenario:**
  - `:343` (`returns execution and run identifiers in session start text`) fails in this repo checkout because `.876/project.json` belongs to `org_fa2cfb0bce834ae6a6537830159e5f14` while the test uses `org_test_123` (`projects/invalid-manifest`).
  - `:813` (`ships safe text and matching resources`) fails because `WORKER_INSTRUCTIONS` is 493 words (budget 480).

---

## Nits

- **No-op PATCH on agreed glossary term bumps revision (`apps/api/src/modules/glossary/glossary.service.ts:184-228`):** Unlike `updateStatement` (`knowledge.statements.ts:382-385`), `updateTerm` does not short-circuit when no content field changed; an agent can PATCH `{ expectedRevision, note: "..." }` on a person-agreed glossary term to increment `revision` and append arbitrary `GlossaryTermRevision` rows.
- **Minor `closed_at` / `updated_at` edge case in `brief_fold` (`migration.sql:425-442`):** When the tail Brief `l` is `superseded`, `status` takes the latest non-`superseded` Brief `s2` in the chain, but `closed_at` still reads `l_meta."closed_at"` (which may be `NULL` even when `s2.status = 'completed'`), and `updated_at` takes `GREATEST(b."updated_at", l_meta."updated_at")` without considering intermediate folded Briefs.
- **`upsertSetting` ignores `expectedRevision` on initial create (`apps/api/src/modules/software/knowledge.parts.ts:347-352`):** Supplying `expectedRevision: 3` when no setting exists yet creates revision 1 instead of returning `409 projects/knowledge-conflict`.
- **Detached child `update` can overwrite `reportedRole` after parent ends (`mcp/src/gateway/session.ts:159-164`):** Once the bound parent session ends (`currentBefore === undefined`), `!currentBefore` is true, so a detached owned child passing `{ action: 'update', session: childId, role: 'agent' }` updates `reportedRole`.
- **Out-of-scope Nits & Finding 13 items carried over from `review-phase3.md`:** Glossary project-vs-shared uniqueness case-sensitivity mismatch (`migration.sql:641` vs `:908-909`); `handleIssuesList` cursor check (`mcp/src/handlers.ts:597-611`); `plans/mcp-tool-surface/guidance/tools.json`; dead orchestrator child-session MCP branch vs API deny (`mcp/src/agent-session-tools.ts:918` vs `delivery.worker-authorization.ts:271-277`); `updateBehaviourChange` reading `current` outside `$transaction` (`behaviour.service.ts:159-167`); and unused `listUndecidedStatements` / `listBehaviourChangesForIssues` (Brief 03 item 6).

---

## Audit of Deleted / Skipped / Loosened Tests (`5cec5894..HEAD`)

- **Finding 12 restorations confirmed:**
  1. `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts`: restored the 3 non-`superseded` quorum assertions (`[completed, ready]`, `[failed, failed]`, `[completed, failed]`) and the mixed `[completed, failed]` `cascadeBriefTerminal` test. (Only the removed `'superseded'` status test `never modifies a superseded Brief` remains removed, matching removal of `'superseded'` status.)
  2. `apps/api/src/modules/delivery/__tests__/delivery.decision-migration.integration.test.ts`: restored the 80-line backfill SQL integration test (updated `decision_markdown` -> `body_markdown`).
  3. `mcp/src/gateway/security.test.ts:1307-1466`: added a sweep over all 26 new Phase 3 operations checking policy registration, reader denial (0 fetches), worker policy/foreign-project denial (0 data fetches), unscoped/foreign glossary list, and foreign `glossary_term.get`/`update`.
  4. `apps/api/src/modules/software/knowledge.integration.test.ts`: expanded to cover `setting`, `lifecycle`, `behaviour`, `glossary`, `knowledgeSource`, private-project list exclusion (`projects.list`, `listPortfolioProjects`, `glossary.listTerms`), and an HTTP route smoke test (DB-gated by `PROJECTS_KNOWLEDGE_DB_TESTS=1`; not executed against a DB).
- **Sweep of all 69 modified/added `*.test.ts` / `*.test.tsx` files across `5cec5894..HEAD`:** Zero `.skip`, `.only`, or `.todo` additions. No other test was deleted or loosened (remaining renames/edits reflect `bodyMarkdown`, `parentBriefId`, removed `'superseded'` status, `PROJECT_MEMBER_ROLES` 3->4, and `claudeProfileMissingMcp` -> `checkProfileMcpTools`).

---

## Commands Run and Observed Results

All commands were executed sequentially (one at a time, `--maxWorkers=1`, no dev server, no real database, no migration executed).

| Command | Exit | Observed Result |
| --- | --- | --- |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/software/knowledge.auth.routes.test.ts` | 0 | PASS — 1 file, 9/9 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs.reads.routes.test.ts` | 0 | PASS — 1 file, 21/21 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.status-cascade.test.ts` | 0 | PASS — 1 file, 37/37 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/knowledge-migration.sql.test.ts` | 0 | PASS — 1 file, 3/3 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/project-reads.routes.test.ts` | 0 | PASS — 1 file, 37/37 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/projects/__tests__/projects.test.ts` | 0 | PASS — 1 file, 19/19 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` | 0 | PASS — 1 file, 30/30 passed |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.decision-inbox.test.ts` | 0 | PASS — 1 file, 4/4 passed |
| `pnpm check:database` | 0 | PASS — `check:database: ok (645 known violations in the baseline).` |
| `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema` | 0 | PASS — `The schemas at prisma/schema are valid` (5 PG15+ `SetNull` advisory warnings) |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/knowledge-tools.test.ts` | 0 | PASS — 1 file, 5/5 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/software-tools.test.ts` | 0 | PASS — 1 file, 2/2 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/session.test.ts` | 0 | PASS — 1 file, 6/6 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/security.test.ts` | 0 | PASS — 1 file, 44/44 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/handlers.test.ts` | 0 | PASS — 1 file, 38/38 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/handlers.delivery.test.ts` | 0 | PASS — 1 file, 56/56 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/gateway/definitions.test.ts` | 0 | PASS — 1 file, 7/7 passed |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/agent-session-tools.test.ts` | 1 | FAIL — 27/29 passed; 2 failed (`:343` `.876/project.json` org mismatch; `:813` `WORKER_INSTRUCTIONS` 493 > 480 words) |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/plans.test.ts` | 0 | PASS — 1 file, 33/33 passed |
| `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/daemon/claude-profile-mcp.test.ts` | 0 | PASS — 1 file, 3/3 passed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api typecheck` | 2 | 252 total errors (matches pre-branch PROJ-162 baseline of 252); **0 new errors** in any file added or production file modified in `HEAD~1..HEAD` (only 1 pre-existing error in untouched line `docs.reads.routes.test.ts:155`) |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` | 2 | **117 errors**, all introduced in `5cec5894..HEAD` (107 in `knowledge-tools.ts` and 6 in `software-tools.ts` from `sdk/src/resources/knowledge.ts:53,59` `z.ZodTypeAny`, plus 4 in `format.test.ts:334`, `security.test.ts:1169`, `knowledge-tools.test.ts:561,566`) |

---

## What I Did Not Read

- Full bodies of pre-existing Fix Batch C tests and runtime files (`cli/src/daemon/{commands,delegate-cli,delegations,engine,git-env,preflight,run-command,service,worktree}.test.ts`, `sdk/src/agent-daemon/*`) outside `HEAD~1..HEAD` (only scanned their test-title/skip diffs in `5cec5894..HEAD`).
- Full bodies of `mcp/src/handlers.test.ts`, `mcp/src/handlers.delivery.test.ts`, `mcp/src/gateway/read.test.ts`, `mcp/src/gateway/definitions.test.ts`, `apps/api/src/modules/projects/__tests__/{project-reads.routes,projects}.test.ts`, and `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` (ran them, did not line-read untouched sections).
- Live-DB integration suites (`knowledge.integration.test.ts`, `delivery.decision-migration.integration.test.ts`) were read in full and typechecked, but not executed against a database (prohibited by brief).
- `@876/agent-runtime` and `@876/projects` SDK typechecks were not run (brief requested API and MCP typechecks).
- `src/**` Next.js web files outside `HEAD~1..HEAD`.
