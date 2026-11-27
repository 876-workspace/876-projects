# Phase 4 report: Types, states and required columns are enforced

Status: **completed** (uncommitted in `/root/projects/876-projects`, branch `feature/software-understanding`, ready for review and commit by orchestrator).

## Handoff audit (state of uncommitted working tree before continuation)

An earlier worker left eight uncommitted migrations (`20261128010000` through `20261128080000`), Prisma schema edits, `apps/api/src` and `sdk/src/types` changes, `scripts/database-schema-baseline.json`, `apps/api/package.json`, and scratch file `apps/api/.db4-diff.tmp.config.ts` without writing a report. Below is the verified status of each Brief 04 item and each of the three extra launch-note items at handoff, followed by what was completed and corrected in this continuation.

| # | Item | Status at handoff | Final status | Evidence |
|---|---|---|---|---|
| B4-1 | 5 plain timestamps → BigInt seconds / `Timestamptz(3)`; 1 `Int` `createdAt` → `BigInt` | **done** (unverified) | **done** | `20261128010000_time_columns`, `docs.prisma` (`archivedAt BigInt?`), `local-providers.prisma` (`createdAt BigInt`, 4 `@db.Timestamptz(3)`), `docs.*`, `timestamps.ts`, `local.repository.ts`, `storage-client.ts`. Fixed stale `.toBe(1795026000n)` assertion in `docs.archive.test.ts:926`. 0 `timestamptz` and 0 `integer-at` baseline entries; 0 plain timestamps and 0 `int` `*_at` columns on rehearsed dump. |
| B4-2 | CHECK constraints for state-like columns from owning Zod enums | **partial** (89 baseline entries left) | **done** | `20261128020000_state_checks` + `20261128070000_plan_association_scope_check` + `20261128090000_state_checks_remaining` + `20261128110000_state_checks_corrections`. All **144** closed state columns registered in `apps/api/src/db/state-checks.ts` from owning Zod enums/lists; 25 genuinely open / tenant-defined / external-provider / retired columns documented inline with `@schema-check-ignore state-check`. Baseline reduced **167 → 0**; `state-checks.integration.test.ts` exercises all 144 live constraints. |
| B4-3 | Make 2 nullable `tenant_id` columns required; review every nullable column the lifecycle always fills | **not started** | **done** | `20261128100000_required_columns` promotes `PlanRevision.draftedByKind`, `DocsSection.contentFormat`, and `DocsRevisionSection.contentFormat` to `NOT NULL`. Hybrid global/tenant `AiModelAlias.tenantId` and `AiModelObservation.tenantId` stay nullable by design under existing DB CHECKs (documented in `ai-catalog.prisma`, see below). |
| B4-4 | Rename 27 camelCase columns with `@map` | **done** (unverified) | **done** | `20261128030000_snake_case_columns` renames all 27 columns, 9 indexes, and 7 FKs; `@map` added across `local-providers.prisma` (26) and `operation-lock.prisma` (1); raw SQL updated in `delivery.locks-repository.ts` and `delivery.locks-repository.test.ts`. 0 uppercase column names on rehearsed dump. |
| B4-5 | Usage percentages stay `Float` only as measurements with model comment; nothing summed/billed uses `Float` | **done** | **done** | `delivery.prisma` annotates `AgentLimitSnapshot.used`, `limit`, and `usedPercent` with model comments and `@schema-check-ignore float`. 0 `float` baseline entries. Only other `double precision` columns in `projects_rehearsal` are `projects_delivery_capabilities.effort_min/max_hours` in the monorepo extension package (D06). |
| B4-6 | Filtered JSON columns (census §3) become columns or child tables | **partial** | **done** | `20261128040000_json_filter_columns` + `20261128070000_plan_association_scope_check` promote census §3.1 items 1–8. Fixed missed `docs.collectors.test.ts` mock (`where.moduleKey`, line 221) and assertion (line 563), fixed `OutboxEventData.deliveryId?: string | null` TS error in `automation.repository.ts`, and audited census items 9 & 10 (see below). |
| B4-7 | Remove unused schema/policy version fields (`contentSchemaVersion`, `policyVersion`, `structureVersion`) | **done** (unverified) | **done** | `20261128050000_drop_content_schema_version` drops `content_schema_version` from 6 tables; `apps/api/src/platform/rich-content.ts` preserves API response shapes from `contentJson.version`. `DocsPage.structureVersion` kept (active optimistic-concurrency guard in docs revisions/apply); no `policy_version` column exists. |
| Extra-1 | 158-line old migration-vs-schema drift cleanup | **done** (needed re-verify) | **done** | `20261128080000_schema_drift_cleanup` cleans up all 11 tenant FKs, 3 index drops, 5 constraint renames, and 23 index renames. Re-verified after all 11 Phase 4 migrations: `prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema --script --exit-code` exits `0` (`-- This is an empty migration.`). |
| Extra-2 | `WorkflowState` duplicate unique key (`@@unique([id, tenantId])`) | **done** (unverified) | **done** | `20261128060000_workflow_state_tenant_key` drops `projects_issues_workflow_state_id_tenant_id_fkey` and `projects_workflow_states_id_tenant_id_key` and adds `projects_issues_tenant_id_workflow_state_id_fkey` referencing `(tenant_id, id)`. `work-structure.prisma`, `issue.prisma`, and `team-cycle-scheduler.repository.ts` updated; 0 `id_tenantId` references remain. |
| Extra-3 | PROJ-170 (`test:releases-db` `subject_type = 'release'`) | **partial** | **done** | Confirmed from `sdk/src/delivery-enums.ts` (`VERIFICATION_SUBJECT_TYPES`) and `delivery.execution-service.ts` that `release` is **not** a verification subject type (release evidence comes from checks on Runs of Issues in the Release, `release-intelligence.repository.ts:509`). Test was wrong: `release-notes.integration.test.ts` updated to use `delivery.createCheck(ORG, runId, { kind: 'integration-test', ... })`. Registered `Verification.subjectType` in `STATE_CHECKS`. `test:releases-db` passes 6/6 files, 24/24 tests. |

---

## Continuation log & key decisions

### 1. Brief 04 Item 2 — State CHECK constraints (`20261128020000`, `20261128070000`, `20261128090000`, `20261128110000`)
- Exported owning Zod enums in `sdk/src/` (`ai-runtime.ts`, `types/code.ts`, `daemon-commands.ts`, `delivery-enums.ts`, `contracts.ts`, `types/guidance.ts`, `machines.ts`, `plans.ts`, `runtime-contracts.ts`, `types/docs-progressive.ts`, `types/software.ts`) and API module schema files (`ai-catalog.schemas.ts`, `calendar.schemas.ts`, `code.events.ts`, `comments.schemas.ts`, `coordination.schemas.ts`, `delivery.schemas.ts`, `development-links.schemas.ts`, `docs.schemas.ts`, `github-change-set.schemas.ts`, `imports.schemas.ts`, `issues.schemas.ts`, `plans.schemas.ts`, `software.obligation-repository.ts`, `teams.schemas.ts`, `templates.schemas.ts`, `webhooks.schemas.ts`, `goal-details.schemas.ts`, `providers/work/local.repository.ts`).
- Registered **144** closed state columns in `apps/api/src/db/state-checks.ts` (including `Verification.subjectType` for PROJ-170) and generated SQL via `pnpm --filter @876/projects-api db:state-checks ...`.
- Annotated **25** non-closed columns inline with `// @schema-check-ignore state-check: <reason>` across `issue-foundation.prisma` (2), `delivery.prisma` (8), `docs.prisma` (1), `external-work-item.prisma` (2), `issue.prisma` (2), `local-providers.prisma` (3), `workflow-automation.prisma` (2), `operation-lock.prisma` (1), `software.prisma` (2), `external-platform.prisma` (1), and `project-baseline.prisma` (1).
- **Bugs caught and corrected by running all six DB suites (`20261128110000_state_checks_corrections`, also fixed in uncommitted `20261128020000` / `20261128090000` so fresh deploys never fail mid-stream):**
  - `Issue.status` & `ProjectBaselineItem.status`: `apps/api/src/modules/issues/issues.schemas.ts:57` defines `issueStatusSchema` as an open kebab-case regex because `Issue.status` mirrors tenant/team-defined `WorkflowState.key` (`createWorkflowState` / `createTeamWorkflowState` accept custom keys) and is backed by the `workflow_state_id` FK. Dropped the overly narrow 6-value CHECKs and documented inline exemptions.
  - `Plan.kind`: production `plan.repository.ts:200` writes `'issue-plan'` and the table defaults to `'plan'`, in addition to `planKindSchema` (`'exploration' | 'project' | 'goal-plan' | 'implementation'`). Exported `planDbKindSchema` combining `PLAN_PAGE_KINDS` and `planKindSchema`.
  - `RunTaskAttempt.status`: `sdk/src/types.ts:5203` allows `'failed'` in addition to `TASK_STATUSES`. Exported `runTaskAttemptStatusSchema` from `sdk/src/delivery-enums.ts` and `sdk/src/contracts.ts`.
  - `ExecutionRuntimeBinding.runtimeStatus`: external harness bindings (`updateExternalRuntime` in `delivery.repository.ts:2890`) write `'completed' | 'failed' | 'canceled'` in addition to managed daemon `RUNTIME_STATUSES`. Exported `executionRuntimeBindingStatusSchema` from `delivery.schemas.ts`.
  - `WorkItemDevelopmentLink.kind`: `release-intelligence.repository.ts:269` writes internal `'adoption'` links. Exported `workItemDevelopmentLinkKindSchema` from `development-links.schemas.ts`.
  - `TeamAuditEvent.type`: added `'team.member_added'`, `'team.member_role_changed'`, and `'project.team_added'` emitted by `teams.service.ts` lines 902 & 1147.
- **Invalid raw-Prisma fixtures/seed caught by the new CHECKs and corrected to valid owning-enum values (no test assertions weakened):**
  - `apps/api/src/modules/behaviour/daily-review.seed.ts:186` and raw `prisma.verification.create` fixtures in `draft-context.integration.test.ts:248`, `project-foundations.integration.test.ts:156`, `project-p4-fixes.integration.test.ts:277`, `delivery.finalization.integration.test.ts:354,416,830`, `knowledge.integration.test.ts:491`, and `project-access-matrix.integration.test.ts:618`: `kind: 'test'` → `'unit-test'` (valid `CHECK_KINDS` value).
  - `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts:475`: `Run.status: 'active'` → `'implementing'` (valid `RUN_STATUSES` value).
  - `apps/api/src/modules/projects/__tests__/project-reads.integration.test.ts:164`: `DocsPage.unitKind: 'service'` → `'module'` (valid `DOCS_UNIT_KINDS` value).
  - `apps/api/src/modules/coordination/__tests__/draft-context.integration.test.ts:336`: `SoftwareEntity.kind: 'app'` → `'application'` (valid `SOFTWARE_ENTITY_KINDS` value).

### 2. Brief 04 Item 3 — Nullable `tenant_id` & lifecycle-always-filled nullable columns (`20261128100000_required_columns`)
- **Decision on the 2 nullable `tenant_id` columns (`projects_ai_model_aliases.tenant_id`, `projects_ai_model_observations.tenant_id`):**
  - Kept nullable by design and documented in `apps/api/prisma/schema/ai-catalog.prisma`. Both models store hybrid global (`tenant_id IS NULL`) and tenant-scoped (`tenant_id IS NOT NULL`) catalog records, enforced by existing DB CHECKs (`projects_ai_alias_scope_check`, `projects_ai_observation_identity_check`), explicitly exempted in `scripts/check-database-schema.mjs` (`NULLABLE_GLOBAL_TENANT_COLUMNS`), and exercised with `tenantId: null` by `ai-catalog.integrity.integration.test.ts`. Making them `NOT NULL` would break global catalog rows. (`guidance_artifacts.organization_id` uses the same hybrid pattern under `guidance_artifacts_tenant_check`.)
- **Promoted to `NOT NULL` (0 NULLs in `projects_rehearsal`, always filled by the lifecycle):**
  - `PlanRevision.draftedByKind` (`projects_plan_revisions.drafted_by_kind` → `String`, CHECK tightened to remove `IS NULL OR`).
  - `DocsSection.contentFormat` (`projects_docs_sections.content_format` → `String @default("markdown")`).
  - `DocsRevisionSection.contentFormat` (`projects_docs_revision_sections.content_format` → `String @default("markdown")`).
- **Reviewed and intentionally kept nullable:**
  - `Plan.status` (`plans.integration.test.ts:320` tests surfacing a `null` status as corrupted canonical data), `SoftwareEntity.slug` (optional for non-sluggable entities and test fixtures), `ExecutionRuntimeBinding.runtimeUpdatedAt` (unset until first heartbeat in `delivery.repository.ts:2628`), `DocsPublication.publishedByKind` (omitted in merge tests and scheduled for Phase 5 removal).

### 3. Brief 04 Item 6 — Filtered JSON columns (census §3.1, all 10 items)
- **Items 1–8 promoted to typed columns (`20261128040000_json_filter_columns`, `20261128070000_plan_association_scope_check`):**
  1. `projects_plan_associations.scope_target_type` & `scope_target_id` (with CHECK).
  2. `projects_automation_events.delivery_id` (`@@index([tenantId, deliveryId])`; `OutboxEventData.deliveryId` made optional in `automation.repository.ts` so sweep events without a delivery compile cleanly).
  3. `projects_activity_events.subject_key` (filtered in `docs.units.repository.ts` scoped to one execution, already covered by `projects_activity_entity_cursor_idx`; no extra index needed).
  4. `projects_software_entities.module_key` (`@@index([tenantId, projectId, moduleKey])`; fixed `docs.collectors.test.ts` lines 221 & 563).
  5. `projects_ai_models.supports_reasoning` (`Boolean @default(false)`).
  6. `projects_verifications.commit_sha` (`@@index([tenantId, commitSha])`).
  7. `projects_runs.verification_policy`.
  8. `projects_runs.finalization_issue_lifecycle`.
- **Item 9 (`projects_harness_sessions.metadata`):** verified no SQL query filters on `metadata->'authorizedWork'` or `metadata->'authorizationIssueId'` (authorization moved to `work_authorization_events` in an earlier commit; `work-authorization.repository.ts` only writes metadata).
- **Item 10 (`projects_runtime_observer_instances.recognized_class_counts`):** atomic JSONB counter map updated via `jsonb_set` in `runtime.repository.ts:353` and never filtered in a `WHERE` clause; kept as JSONB exception per census §3.1.

---

## Rehearsal on live 24 November dump (`projects_rehearsal`, `127.0.0.1:55444`)

- Created fresh copy `projects_rehearsal_db4` from `projects_rehearsal` (`docker exec knowledge-fix-pg createdb -U postgres -T projects_rehearsal projects_rehearsal_db4`), verified host `127.0.0.1`, and ran `prisma migrate deploy` (applied all 26 pending migrations from `20261124120000_knowledge_data_model` through `20261128110000_state_checks_corrections` cleanly).
- **Violations found in live data & fixes applied by migration SQL:**
  - `projects_executions.status`: **22 rows** had British-spelled `'cancelled'` alongside 11 `'canceled'` rows. `20261128020000_state_checks` updates `'cancelled'` → `'canceled'` before validating `projects_executions_status_check` (and `agent-session.service.ts` / `agent-session.repository.ts` were updated so the reconciler writes `'canceled'`). Post-migration count: `canceled = 33`, `cancelled = 0`.
  - **0 other existing-row violations** across all remaining 143 state CHECKs and all 3 new `NOT NULL` columns (`PlanRevision.draftedByKind`, `DocsSection.contentFormat`, `DocsRevisionSection.contentFormat`).
- **Row-count preservation:** Pre/post table row counts matched across all 273 pre-existing tables except the expected pre-Phase-4 migrations (`20261124180000_one_brief_revisions_and_notes` backfilling `projects_brief_revisions` +177 and `projects_phase_notes` 16→30, and `20261127010000_one_project_roster` dropping `projects_project_collaborators`); Phase 4 migrations (`20261128010000`–`20261128110000`) deleted 0 rows and dropped 0 tables.
- **Post-migration invariants on `projects_rehearsal_db4`:**
  - `timestamp without time zone` columns: **0**
  - `integer`/`smallint` `*_at` columns: **0**
  - Uppercase letters in column names: **0**
  - `projects_workflow_states_id_tenant_id_key`: **0**
  - `content_schema_version` columns: **0**
  - `NOT NULL` on `projects_plan_revisions.drafted_by_kind`, `projects_docs_sections.content_format`, `projects_docs_revision_sections.content_format`: **3/3**
  - Validated CHECK constraints (`convalidated = true`): **326** (the only unvalidated CHECK in the DB is pre-existing `guidance_artifacts_tenant_check` from `projects_rehearsal`).
- **Cleanup:** Dropped `projects_rehearsal_db4` and `db4_shadow` on `knowledge-fix-pg`, and deleted `apps/api/.db4-diff.tmp.config.ts`.

---

## Verification results (observed after final edits)

| Check | Command | Observed result |
|---|---|---|
| Schema guard | `pnpm check:database` | **passed** — `ok (0 known violations in the baseline).` (`{"schema": {}, "extensions": {}}`, down from 176 violations) |
| Guard unit tests | `node --test scripts/check-database-schema.test.mjs` | **passed** — 20 passed, 0 failed |
| Prisma schema validate | `pnpm --filter @876/projects-api exec prisma validate` | **passed** — `The schemas at prisma/schema are valid` |
| Migration vs schema diff | `prisma migrate diff --config .db4-diff.tmp.config.ts --from-migrations prisma/migrations --to-schema prisma/schema --script --exit-code` | **passed** (exit 0) — `-- This is an empty migration.` |
| Fresh rehearsal deploy | `prisma migrate deploy` on fresh copy `projects_rehearsal_db4` (`127.0.0.1:55444`) | **passed** — 26 pending migrations (including all 11 Phase 4 migrations) applied cleanly; copy dropped |
| SDK typecheck | `NODE_OPTIONS=--max-old-space-size=6144 eight76 heavy --class check -- pnpm --filter @876/projects-sdk exec tsc --noEmit` | **passed** (exit 0) — **0 errors** |
| API typecheck | `NODE_OPTIONS=--max-old-space-size=6144 eight76 heavy --class check -- pnpm --filter @876/projects-api exec tsc --noEmit` | **245 pre-existing errors** (baseline at `7a65d402`: 249; **0 new errors added**, 4 fewer than baseline) |
| `test:plans-db` (`plans_test`) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID eight76 heavy --class test -- pnpm --filter @876/projects-api run test:plans-db -- --maxWorkers=1` | **passed** — 3 files, 23 passed, 0 failed |
| `test:docs-db` (`docs_test`) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID eight76 heavy --class test -- pnpm --filter @876/projects-api run test:docs-db -- --maxWorkers=1` | **passed** — 6 files, 46 passed, 0 failed |
| `test:releases-db` (`projects_releases_test`) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID eight76 heavy --class test -- pnpm --filter @876/projects-api run test:releases-db -- --maxWorkers=1` | **passed** — 6 files, 24 passed, 0 failed (verifies PROJ-170) |
| `test:projects-db` (`projects_foundation_test`) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID eight76 heavy --class test -- pnpm --filter @876/projects-api run test:projects-db -- --maxWorkers=1` | **passed** — 10 files, 194 passed, 0 failed (includes `tenant-keys.integration.test.ts` and `state-checks.integration.test.ts` covering all 144 CHECK constraints) |
| `test:issues-db` (`issues_foundation_test`) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID eight76 heavy --class test -- pnpm --filter @876/projects-api run test:issues-db -- --maxWorkers=1` | **passed** — 4 files, 22 passed, 0 failed |
| `test:delivery-db` (`delivery_test`) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID eight76 heavy --class test -- pnpm --filter @876/projects-api run test:delivery-db -- --maxWorkers=1` | **passed** — 21 files, 183 passed, 0 failed |
| `test:posts-db` (`posts_test`, bonus) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID PROJECTS_POSTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/posts_test eight76 heavy --class test -- pnpm --filter @876/projects-api run test:posts-db -- --maxWorkers=1` | **passed** — 1 file, 5 passed, 0 failed (run prior to `20261128110000`, unaffected by it) |
| `test:coordination-db` (`coordination_test`, bonus) | `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID COORDINATION_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/coordination_test eight76 heavy --class test -- pnpm --filter @876/projects-api run test:coordination-db -- --maxWorkers=1` | **passed** — 1 file, 12 passed, 0 failed (run prior to `20261128110000`, unaffected by it) |
| Targeted Phase 4 unit tests | `vitest run --maxWorkers=1` on `docs.collectors.test.ts`, `delivery.locks-repository.test.ts`, `comments.test.ts`, `portal-serializers-extended.test.ts`, `automation.{outbox,service,development}.test.ts`, `agent-session.repository.test.ts`, `discussions.test.ts`, `docs.*`, `plans.*`, `docs.archive.test.ts` (idempotency test) | **passed** (note: `docs.archive.test.ts` has 5 unrelated pre-existing mock errors `projectMember.findMany is not a function` / `tenant.findUnique` from `project-access.ts`; the Phase 4 idempotency assertion at line 926 passes) |
| Machine cleanliness | `fleet-reap`, `df -h /`, `docker exec knowledge-fix-pg psql -U postgres -Atc "SELECT datname ..."` | **clean** — 0 orphaned workers, `/` at 83% (13G free), `projects_rehearsal_db4` & `db4_shadow` dropped, `.db4-diff.tmp.config.ts` deleted |

## Migrations added (uncommitted)
1. `apps/api/prisma/migrations/20261128010000_time_columns/migration.sql`
2. `apps/api/prisma/migrations/20261128020000_state_checks/migration.sql`
3. `apps/api/prisma/migrations/20261128030000_snake_case_columns/migration.sql`
4. `apps/api/prisma/migrations/20261128040000_json_filter_columns/migration.sql`
5. `apps/api/prisma/migrations/20261128050000_drop_content_schema_version/migration.sql`
6. `apps/api/prisma/migrations/20261128060000_workflow_state_tenant_key/migration.sql`
7. `apps/api/prisma/migrations/20261128070000_plan_association_scope_check/migration.sql`
8. `apps/api/prisma/migrations/20261128080000_schema_drift_cleanup/migration.sql`
9. `apps/api/prisma/migrations/20261128090000_state_checks_remaining/migration.sql`
10. `apps/api/prisma/migrations/20261128100000_required_columns/migration.sql`
11. `apps/api/prisma/migrations/20261128110000_state_checks_corrections/migration.sql`

## Not done / Left for orchestrator
- Working tree changes are intentionally **uncommitted** (per worker rules); `plans/software-understanding/` was left untouched (owned by other workers).
- Extension schemas (`PROJECTS_SCHEMA_EXTENSIONS_DIR`, monorepo) were not checked here (D06).
- Full repo unit test suite (`pnpm --filter @876/projects-api test`) was not run; targeted unit tests for modified Phase 4 modules and all 6 required DB integration suites (plus `posts-db` and `coordination-db`) were run and passed.
