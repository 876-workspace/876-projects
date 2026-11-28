# Review: Phase 3 and fix batches (`5cec5894..HEAD`)

Read-only review of `git diff 5cec5894..HEAD` (202 files, +14,701 / -1,197 on `feature/software-understanding`, plus `5cec5894~1..5cec5894 --stat` for context).

## Summary

**Do not merge as-is.** Six blockers across API authorization, cross-project private-data isolation, and destructive migration/FK behavior must be fixed before deploying or running `20261124120000_knowledge_data_model`.

Identity trace for D02 ("person-only"): `actorFromRequest` (`apps/api/src/modules/software/knowledge.actor.ts:24-60`) derives `kind: 'person'` solely from `getSessionPrincipal(res)` populated by Core-verified `requireSessionAccess` (`apps/api/src/http/session-auth.ts:63-134`) with `verified.organizationId === req.params.organizationId`. It ignores `x-actor-user-id`, request body actor fields (strict Zod schemas), and dual service+session headers. **However**, the route guards never check user permissions, team access, or project role (Blocker 1).

---

## Blockers

### 1. New Phase 3 routes enforce no user permission, team policy, or project role
- **Where:** `apps/api/src/modules/software/knowledge.routes.ts:9-25`, `apps/api/src/modules/behaviour/behaviour.routes.ts:9-14`, `apps/api/src/modules/glossary/glossary.routes.ts:9-17`, `apps/api/src/modules/software/software.routes.ts:51-55`, `apps/api/src/modules/software/knowledge.actor.ts:83-99`
- **Failure scenario:** All 27 routes mount `requireInternalKeyOrSession({ module: 'documentation' })` with no `permission`/`anyPermission` and no `docsTeamAuthorization()` or `resolveApprovalActor()` (unlike `projects.routes.ts`, `releases.routes.ts`, `issues.routes.ts`, and `docs.routes.ts` + `docs.approval-actor.ts:25` which requires `docs.maintain`). Because `session-auth.ts:104-117` skips permission checks when `permission`/`anyPermission` are omitted, any signed-in org member or guest with `permissions: []` (or a private-project `ProjectMember` with `role: 'viewer'`) resolves as `kind: 'person'` and can `POST`/`PATCH`/`PUT` all knowledge resources — including marking statements `agreed`/`rejected`/`reviewed`, examples `confirmed`, changes `reviewed`/`surprised`, and glossary terms `agreed`.

### 2. Cross-project private-data exfiltration and existence oracle via Issue/Decision links + `entityUnderstanding`
- **Where:** `apps/api/src/modules/software/knowledge.statements.ts:174-193`, `apps/api/src/modules/behaviour/behaviour.service.ts:68-74`, `apps/api/src/modules/software/knowledge.understanding.ts:139-148`
- **Failure scenario:** `checkLinks` (`knowledge.statements.ts:178-191`) and `links` (`behaviour.service.ts:68-74`) validate `issueId` and `decisionId` only against `{ id, tenantId }` without checking `projectId` or `canReadProject`. `entityUnderstanding` (`knowledge.understanding.ts:139-148`) then fetches `decisionRows` and `issueRows` by `{ tenantId, id: { in: ... } }` without filtering out `hiddenProjectIds`. A non-member person or Project A worker can probe existence of IDs in **private Project B** (404 vs 201), attach them to a statement in public Project A, and call `GET /projects/A/software-entities/:ref/understanding` to read private Project B's issue `identifier`/`title` and decision `title`/`status`/`number`.

### 3. Worker delegation scope bypass and private-project leakage on Glossary and Knowledge Sources
- **Where:** `apps/api/src/modules/delivery/delivery.worker-authorization.ts:850-859,886-892`, `apps/api/src/modules/glossary/glossary.controller.ts:89-119`, `apps/api/src/modules/glossary/glossary.service.ts:283-288,324-433`, `apps/api/src/modules/software/knowledge.actor.ts:139-152`, `mcp/src/knowledge-tools.ts:640-658,956-1003`
- **Failure scenario:**
  - `GET /glossary-terms` without `?project=` is permitted for any worker with `software.read` (`delivery.worker-authorization.ts:858`, `mcp/src/knowledge-tools.ts:644`). `glossary.service.ts:284-287` excludes only `hiddenProjectIds`, which only checks `visibility === 'private'` (`knowledge.actor.ts:144-151`). A worker granted only Project A reads glossary terms from every `organization`-visibility project in the tenant. (`knowledge.understanding.ts:49-50,79-90` has the same worker scope leak across cross-project entity relations.)
  - `listSources` and `getSource` (`glossary.service.ts:393-433`) take no `actor` at all, and `delivery.worker-authorization.ts:886-890` allows any worker with `software.read` to list/get all org `KnowledgeSource` rows — leaking repository IDs, file paths, commits, and record IDs of private projects. `PUT /knowledge-sources` (`delivery.worker-authorization.ts:891-892`, `glossary.service.ts:331-342`) lets any orchestrator or signed-in org user overwrite sources in any repository in the tenant without project authorization.

### 4. Private-project filtering in `docs.reads.ts` is unwired in `docs.controller.ts`
- **Where:** `apps/api/src/modules/docs/docs.reads.ts:51-76,300-672`, `apps/api/src/modules/docs/docs.controller.ts:289-439`
- **Failure scenario:** `docs.reads.ts` added `actor?: KnowledgeActor` to `listNav`, `readCatalog`, `readSetMenu`, `retrieveDetail`, `listRevisions`, and `search` to return `404` on private projects, but `docs.controller.ts` never passes `actor: actorFromRequest(req, res)`. A signed-in non-member hitting `GET /projects/:privateProjectId/docs/pages/:pageRef` (session-accessible) bypasses `canReadProject` and reads private documentation.

### 5. `ON DELETE NO ACTION` on five new composite FKs breaks Brief/Run/Issue/Decision/Repository deletion
- **Where:** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql:650,662,665,731,740,779`, `apps/api/prisma/schema/delivery.prisma:569`, `apps/api/prisma/schema/knowledge.prisma:40-41,224,254`, `apps/api/src/modules/delivery/delivery.repository.ts:1162-1164`
- **Failure scenario:** Deleting a Brief cascades to `projects_brief_revisions` (`migration.sql:779`), which is referenced by `projects_executions.brief_revision_id` with `ON DELETE NO ACTION` (`migration.sql:650`). `deleteBrief` (or Run deletion) now fails with PostgreSQL `23503` whenever any Execution ran against that Brief (contradicting `Execution.brief`'s `onDelete: SetNull`). The same `23503` crash blocks deleting any Decision linked to a `SoftwareStatement` (`:662`), any Issue linked to a `SoftwareStatement` (`:665`) or `BehaviourChange` (`:731`), or any Repository whose `KnowledgeSource` is linked to a `GlossaryTerm` (`:740`), and risks failing `Tenant`/`Project` cascade deletes depending on cascade order.

### 6. Destructive migration `brief_fold` folds across Runs, drops continuation notes on non-phase Briefs, and risks aborting on `canceled` Briefs
- **Where:** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql:346-426,502-529,539,796-797`
- **Failure scenario:**
  - `brief_fold` (`:350-364`) matches `p.phase_id = b.phase_id` without checking `p.run_id = b.run_id`. If Run 2 had a successor Brief `B2` for the same phase as Run 1's Brief `B1`, `B2` is deleted (`:518`) and Run 2's `projects_executions`, `projects_verifications`, `projects_run_dependencies`, and `projects_run_dispatch_items` are repointed (`:416-423,515`) to Run 1's `B1`, violating `brief.runId === execution.runId` (`delivery.execution-service.ts:253`, `delivery.worker-authorization.ts:631`).
  - Continuation notes are inserted only `WHERE revision > 1` (`:393`), then `:539` drops `predecessor_brief_id`, `lineage_kind`, and `continuation_reason` — permanently losing lineage and `continuation_reason` on all phase-less (`phase_id IS NULL`) and cross-phase successor Briefs.
  - Line `:405` sets `status = b.status` when the newest folded Brief is `superseded`, which can revert a `draft -> failed -> superseded` chain back to `draft`, and `:402-413` never advances `updated_at`.
  - Line `:529` only rewrites `status = 'superseded'` before adding `projects_briefs_status_check` (`:796-797`); if production contains any Brief with `status = 'canceled'`/`'cancelled'` (handled in `delivery.repository.ts:218` and `brief-attempts.ts:92`), the migration aborts.

---

## Should fix

### 7. PROJ-158 session-isolation gaps on shared MCP connections
- **Where:** `mcp/src/gateway/session.ts:159-164`, `mcp/src/agent-session-tools.ts:557-566,727,840-865,896,907`, `mcp/src/handlers.ts:3100-3134`
- **Failure scenarios:**
  - `gateway/session.ts:159-162`: `affectsBoundSession` checks `!args.session`, which is always `true` on `action: 'start'`. A sub-agent calling `projects_session({ action: 'start', parent: parentId, role: 'agent' })` still clobbers the parent's `reportedRole` from `'orchestrator'` to `'agent'`.
  - `agent-session-tools.ts:557-566,727,841`: When `!config.principal`, a sub-agent calling `session.start` without `parent` bypasses the bound-session check, replaces `currentSession`, prunes all `ownedChildSessions` (`:93`), and because `requestBound` precedes `envBound` (`:841`), even overrides `PROJECTS_EXECUTION_ID`.
  - `handlers.ts:3100-3106`: `sharedParentSession` is disabled whenever `principalSession` or `PROJECTS_EXECUTION_ID` is set, so in-process sub-agents under a managed orchestrator still rebind the parent session; conversely, when `lineage.kind === 'parent'` exists on a shared connection (`:3131-3134`), the API attaches the child to the grandparent while `:3189` registers ownership under `sharedParentSession`.
  - `agent-session-tools.ts:907,896`: Ending the parent calls `setCurrentSession()`, clearing `ownedChildSessions`; if two sub-agents are still running, `child1`'s next update adopts `currentSession = child1`, causing `child2`'s update to fail with `auth/forbidden-capability`. Also, when `boundSession` is unset (`:856`), any arbitrary `session` ID is mutated and adopted.

### 8. Cross-tenant / private-project cursor oracle on all 7 new paginated list endpoints
- **Where:** `apps/api/src/modules/software/knowledge.statements.ts:537`, `apps/api/src/modules/software/knowledge.parts.ts:251,409,614`, `apps/api/src/modules/behaviour/behaviour.service.ts:256`, `apps/api/src/modules/glossary/glossary.service.ts:315,429`
- **Failure scenario:** Unlike `issues.repository.ts:399-405` (which validates cursor ownership in `tenantId`), all 7 queries pass `{ cursor: { id: filters.after }, skip: 1 }` directly to Prisma. Supplying a foreign tenant's or private project's ID as `starting_after` leaks that record's ordering position (`createdAt`, `term`, or `path`) relative to the caller's rows.

### 9. Broken optimistic concurrency, null-clearing, and confirmed-example protection in knowledge writes
- **Where:** `apps/api/src/modules/software/knowledge.statements.ts:363-402`, `apps/api/src/modules/glossary/glossary.service.ts:149-227`, `apps/api/src/modules/software/knowledge.parts.ts:167-169,305-338`
- **Failure scenarios:**
  - `updateStatement` (`:363-402`) and `updateTerm` (`:176-226`) insert the revision row *before* `updateMany({ where: { id, revision } })`. Concurrent PATCHes with the same `expectedRevision` collide on `(statement_id, revision)` / `(term_id, revision)` `P2002`, producing an uncaught `500` in `updateStatement` and `projects/knowledge-duplicate` in `updateTerm` instead of `409 projects/knowledge-conflict`.
  - `upsertSetting` (`knowledge.parts.ts:309-338`) checks `expectedRevision` then updates by `{ id }` without `revision` in `where` (TOCTOU race), and converts `defaultValue: null` / `allowedValues: null` to `undefined` (`:318-325`), preventing callers from clearing JSON fields to `NULL`.
  - `updateExample` (`knowledge.parts.ts:167-169`) lets an agent edit a **person-confirmed** example, silently clearing `confirmedByUserId`/`confirmedAt` to `null` (inconsistent with `updateStatement` and `updateTerm`, which block agents from modifying person-agreed records).

### 10. MCP `glossary_term.update` fetches before authorization, and project keys fail worker scope checks
- **Where:** `mcp/src/knowledge-tools.ts:109-911` (specifically `:755-766`)
- **Failure scenario:** `glossary_term.update` (`:756`) calls `client.knowledge.glossaryTerms.retrieve` before checking write scope or capability, issuing an unprivileged API read and returning 404 vs 403. Separately, all project-scoped tools in `knowledge-tools.ts` accept `'Existing Project ID or key.'` but pass raw `args.projectId` to `requireReadCapability`/`requireWriteCapability` without resolving keys to IDs, rejecting valid workers passing a project key (`PROJ`) against `grant.projectId` (`prj_...`).

### 11. Migration non-transactional / re-run footguns
- **Where:** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql:6,346,371,502,537-541`
- **Failure scenario:** `CREATE FUNCTION pg_temp.uuidv7_hex()` (`:6`) lacks `OR REPLACE` (re-running in the same session after a rollback fails); `CREATE TEMP TABLE ... ON COMMIT DROP` (`:346,371,502`) crashes at `:376` if run without `--single-transaction`; `DROP CONSTRAINT`/`DROP INDEX` (`:537-541`) omit `IF EXISTS`.

### 12. Deleted/weakened tests and missing Phase 3 DB test coverage
- **Where:** `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts:974-995,1274-1310`, `apps/api/src/modules/delivery/__tests__/delivery.decision-migration.integration.test.ts:183-269`, `mcp/src/gateway/security.test.ts:303-330`, `apps/api/src/modules/software/knowledge.integration.test.ts:15-111`
- **Failure scenarios:**
  - `delivery.status-cascade.test.ts` deleted three valid non-`superseded` quorum assertions (`[completed, ready]`, `[failed, failed]`, `[completed, failed]`) and the mixed `[completed, failed]` `cascadeBriefTerminal` test — quorum regressions will now pass CI.
  - `mcp/src/gateway/security.test.ts:303-330` added `isLegacyOperation` to skip all 25 new Phase 3 operations in the worker/policy sweep, while the manual test only exercises 5 of them (`example.*`, `setting.*`, `lifecycle.*`, `behaviour_change.*`, `glossary_term.get`/`update`, `knowledge_source.list`/`get` are unswept).
  - `delivery.decision-migration.integration.test.ts:183-269` deleted its 80-line backfill SQL test without replacing it.
  - `knowledge.integration.test.ts` (6 service-only tests) omits HTTP route DB tests, `behaviour`/`glossary`/`setting`/`lifecycle`/`knowledgeSource` DB tests, and private-project list exclusion tests (`projects.list`, `projects.portfolio`, `glossary.listTerms`) required by `03-knowledge-data-model.md:25`.

### 13. Incomplete Phase 3 contract updates and scope creep
- **Where:** `cli/src/plans.ts:126-207`, `apps/api/src/modules/software/knowledge.statements.ts:814`, `apps/api/src/modules/behaviour/behaviour.service.ts:266`, `apps/api/src/modules/delivery/delivery.decision-insights.ts:199`, `src/**` (11 files)
- **Failure scenarios:**
  - `cli/src/plans.ts:126-207` (`formatDecisionFile`) still reads removed fields (`contextMarkdown`, `decisionMarkdown`, `rationaleMarkdown`, `verificationMarkdown`) instead of `bodyMarkdown` — `eight76 plans export` will silently write empty Decision bodies.
  - Brief 03 Work item 6 is incomplete: `listUndecidedStatements` (`knowledge.statements.ts:814`) and `listBehaviourChangesForIssues` (`behaviour.service.ts:266`) have zero callers; `docs.undecided.ts`, `docs.why.ts`, and `docs.changes.ts` were not extended.
  - `delivery.decision-insights.ts:199` still references removed Brief status `'superseded'`.
  - Scope creep outside `03-knowledge-data-model.md`: 11 `src/**` web files were edited despite "No screens." (to keep Decision `bodyMarkdown` compiling), and Fix Batches B (`mcp/`) and C (`cli/`, `sdk/src/agent-daemon/`) are mixed into the same branch diff.

### 14. Pre-launch compatibility shims, duplicate aliases, and mock-workaround optional calls
- **Where:** `mcp/src/software-tools.ts:181-187,520-526`, `mcp/src/handlers.ts:626-627,3230`, `mcp/src/schemas.ts:1437-1438,3745-3746`, `apps/api/src/modules/projects/projects.serializers.ts:613,621,629`, `cli/src/daemon/preflight.ts` (`claudeProfileMissingMcp`)
- **Failure scenarios:**
  - `mcp/src/software-tools.ts:181,520` uses optional chaining (`client.knowledge?.statements?.list(...).catch(...)` and `client.knowledge?.glossaryTerms?.list(...).catch(...)`) to work around incomplete test mocks, silently swallowing real API/auth errors in `projects_context` so agents get zero rules/terms without any warning.
  - `mcp/src/handlers.ts:626-627` emits dual cursor aliases (`nextCursor` and `nextStartingAfter`); `:3230` emits dual ID aliases (`executionId` and `sessionId`).
  - `projects.serializers.ts:613,621,629` keeps `visibility?: string` optional with `'organization'` fallback instead of requiring the non-null column.
  - No `schemaVersion`/`apiVersion`/`formatVersion` fields were added (`revision` columns are optimistic-locking/history counters per Plan §5).

---

## Nits

- **Glossary uniqueness case-sensitivity mismatch (`migration.sql:605` vs `:853-854`):** Shared terms (`project_id IS NULL`) enforce uniqueness on `lower("term")`, while project terms enforce case-sensitive `"term"`, allowing `"Invoice"` and `"invoice"` in the same project.
- **Cross-project cursor oracle in `handleIssuesList` (`mcp/src/handlers.ts:597-611`):** On an empty page, `client.issues.retrieve(orgId, startingAfter)` does not verify `cursorCheck.data.projectId` against `query.project`, distinguishing nonexistent IDs (`projects/invalid-cursor`) from IDs in another project (empty success).
- **Out-of-sync tool-surface artifact (`mcp/src/gateway/definitions.test.ts:15-21`):** Repointed from `plans/mcp-tool-surface/guidance/tools.json` to `mcp/src/__fixtures__/tool-surface.json`; the plan JSON is now stale.
- **Dead MCP branch vs server deny (`mcp/src/agent-session-tools.ts:858` vs `delivery.worker-authorization.ts:266-273`):** MCP permits an orchestrator principal to target owned child sessions, but the API worker-auth guard rejects `sessionId !== grant.executionId` (fail-closed, misleading).
- **Read outside transaction (`apps/api/src/modules/behaviour/behaviour.service.ts:145-155`):** `updateBehaviourChange` reads `current` outside `$transaction`.

---

## What I did not read

- Most of Fix Batch C's `cli/src/**` and `sdk/src/agent-daemon/**` diffs (inspected only `cli/src/plans.ts`, `cli/src/daemon/worktree.ts`, `cli/src/daemon/git-env.ts`, and `plans/software-understanding/reports/fix-batch-c-report.md`).
- Full bodies of new test suites (`mcp/src/knowledge-tools.test.ts`, `mcp/src/gateway/session.test.ts`, `mcp/src/gateway/read.test.ts`, `mcp/src/delegate-tools.test.ts`, `mcp/src/test-support/no-leaked-daemon.*`, `mcp/src/handlers.delivery.test.ts`, `mcp/src/handlers.test.ts`, `cli/src/daemon/*.test.ts`).
- Full body of `5cec5894~1..5cec5894` (checked `--stat` only, per brief).
- `plans/software-understanding/{handoff.md,runbook.md}` diffs.
- No tests, builds, typechecks, or migrations were executed (read-only review).
