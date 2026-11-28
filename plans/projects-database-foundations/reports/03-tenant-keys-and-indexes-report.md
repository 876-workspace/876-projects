# Phase 3 report: Cross-tenant links are impossible and every foreign key is indexed

Status: all six subjects done in the working tree (see "What is left" for the open items). Nothing committed, nothing pushed, no MCP calls. Only local databases were used: the `knowledge-fix-pg` container on 127.0.0.1:55444 and the suite container on 127.0.0.1:55438. No hostbox or Neon connection.

## Method (every subject)

1. A codemod (kept in the scratch directory, not in the repository) rewrote each single-column relation between tenant-owned models to `fields: [tenantId, x], references: [tenantId, id]`, added `@@unique([tenantId, id])` to parents that lacked it, added `@@index` (tenant column first) for uncovered foreign keys, and removed plain indexes that repeat the start of another index of the same model. Where Prisma insists on it for a one-to-one relation it also added `@@unique([tenantId, x])`.
2. SQL was generated offline with `prisma migrate diff --from-schema <previous state> --to-schema <new state> --script`, then edited by a script: new `tenant_id` columns are added nullable, filled from the parent row, then set NOT NULL; each new foreign key is added `NOT VALID` and validated in the same migration; `ON DELETE SET NULL` became `ON DELETE SET NULL (parent_column)` so the tenant column is never nulled (Prisma cannot express this; the schema keeps `onDelete: SetNull`, as in the earlier delegation-token migration); `DROP CONSTRAINT` names are resolved against the live catalog because some hand-written historical constraints have non-default names.
3. Each migration was applied, in one transaction, to `projects_rehearsal_db3`, a copy of `projects_rehearsal` (the 24 November dump) brought to the repository head. Then applied to the six suite databases with `prisma migrate deploy` (host printed and confirmed 127.0.0.1 each time).
4. New test `apps/api/src/db/__tests__/tenant-keys.integration.test.ts` (added to the `test:projects-db` suite include list). It reads every tenant-keyed foreign key from the catalog; for each one it inserts a child row naming another tenant's parent inside a rolled-back transaction and expects SQLSTATE 23503 naming that constraint, then a same-tenant control insert that must succeed. It also asserts the catalog has at least as many tenant-keyed keys as the Prisma schema declares.

## Subjects

| # | Subject | Migration | Schema files | FKs replaced / added | SET NULL (col) | Unique added | Indexes added / dropped | New tenant columns |
|---|---|---|---|---|---|---|---|---|
| 1 | issues | `20261126010000_tenant_keys_issues` | issue, label, work-structure, template, workflow-automation, custom-modules, tenant | 48 / 50 | 12 | 14 | 29 / 1 | `projects_issue_labels`, `projects_custom_fields_on_types` |
| 2 | plans and delivery | `20261126020000_tenant_keys_plans_delivery` | plans, delivery, coordination, runtime, guidance, review | 103 / 105 | 41 | 23 | 42 / 7 | `projects_execution_launch_provenance`, `projects_model_calls` |
| 3 | docs and software | `20261126030000_tenant_keys_docs_software` | docs, software, collaboration-portal, project-source, knowledge | 47 / 49 | 4 | 11 | 25 / 7 | `projects_docs_revision_sections`, `projects_docs_teamspace_membership_sources` |
| 4 | releases and code | `20261126040000_tenant_keys_releases_code` | release, code, external-work-item, external-platform, development-link | 27 / 27 | 7 | 10 | 16 / 3 | none |
| 5 | people | `20261126050000_tenant_keys_people` | team, time, calendar, layout | 12 / 13 | 7 | 3 | 10 / 0 | `projects_team_membership_sources` |
| 6 | the rest | `20261126060000_tenant_keys_rest` | project, project-baseline, finance, ai-catalog, initiative and the others | 8 / 8 | 3 | 3 | 21 / 4 | none |

Totals: 245 single-column parent links replaced by `(tenant_id, parent_id)` keys (the plan counted 237 from the live database; the schema also held composites the check did not flag), 9 new `tenant_id` columns, 64 unique keys, 143 indexes added, 22 duplicate or narrowed indexes dropped.

Special cases:
- `GitHubRepositoryConnection.installation` references `installation_id`, not `id`: keyed `(tenant_id, installation_id)` with `@@unique([tenantId, installationId])` on `GitHubWorkspaceInstallation` (model has no `id`, so its `tenant-unique` is exempted inline with the reason).
- `GuidanceArtifact`, `GuidanceRevision`, `GuidanceAudit` stay on the exception list (inline `@schema-check-ignore`, reasons in `guidance.prisma`): system guidance has `organization_id` NULL, so no tenant key can exist for every row. These are the only global-catalogue relations that stay.
- `WorkflowState` got `@@unique([tenantId, id])` beside its older `@@unique([id, tenantId])` (the older composites that list the tenant column last were not rewritten); the duplicate old unique index can be removed in phase 4.
- Time-column index review (10 indexes): kept with a named query: `projects_issues` (4, list sorts by `updated_at`), `projects_execution_runtime_bindings (runtime_status, heartbeat_at)` (stale-binding sweep in `agent-session.repository.ts`), `projects_harness_sessions (tenant_id, status, last_seen_at)` (list ordered by `last_seen_at`), `projects_project_templates (tenant_id, updated_at)` (template lists). Dropped: `projects_runs (tenant_id, updated_at)` (no query). Narrowed to `(tenant_id, capture_status)`: `projects_agent_transcripts` and `projects_agent_trace_artifacts` (retention and expiry filter on `capture_status` and `captured_at`, never on `updated_at`).

## Rehearsal on the 24 November dump (`projects_rehearsal_db3`)

- Violations found when validating the new constraints: none. Every migration applied in one transaction with all new foreign keys validated; nothing needed a fix. (No cross-tenant links exist in the dump.)
- Row counts of all 288 tables before and after all six migrations: identical (`diff` of the two count lists is empty).
- Catalog after the migrations: 0 single-column foreign keys between two tenant tables (was 237 in the plan's count); 2 of 555 foreign keys with no covering index (was 206), both in extension tables outside this schema (`projects_change_orders.to_baseline`, `projects_client_requests.duplicate_of`); they belong to the extension packages' own migrations (decision D06).
- The 5 pending repository migrations that the dump had not yet applied were applied first with `psql`.

## Application code that had to follow (no API or SDK response shape changed)

- New `tenant_id` columns: `issues.repository.ts` (`setLabels(tenantId, issueId, labelIds)`, checked creates connect `tenant`), `issues.service.ts`, `templates.repository.ts`, `delivery.repository.ts` (launch provenance, two places), `runtime.ingest.service.ts` and `runtime.repository.ts` (model call), `docs.apply.repository.ts`, `docs.revisions.repository.ts`, `docs.teamspace-membership-sync.ts`, `docs.teamspaces.routes.ts`, `teams.service.ts`, plus `project-foundations.integration.test.ts`, `delivery.foundation.integration.test.ts`, `github-issues-import-sync.test.ts` (expected call argument) and `src/scripts/test-teams-foundation.ts`.
- Nested creates cannot carry `tenantId` once the relation includes it (Prisma rejects it at run time, and the types do not catch it): removed from `plan-phases.repository.ts`, `comments.repository.ts` and `knowledge.walkthroughs.ts` (the last was already broken before this phase).
- `vitest.projects-db.config.ts` now includes `src/db/__tests__/*.integration.test.ts`.

## Verification (real results)

| Command | Result |
|---|---|
| `pnpm check:database` | passed: "ok (176 known violations in the baseline)"; baseline went from 656 to 176. Remaining: timestamptz 5, float 3, integer-at 1, state-check 167 (phase 4). `tenant-column`, `tenant-unique`, `cross-tenant-fk`, `fk-index` are all 0. |
| `prisma validate` (apps/api) | passed ("The schemas at prisma/schema are valid"); SetNull-on-required-field warnings are the intended `ON DELETE SET NULL (col)` cases |
| `tsc --noEmit` (apps/api, 6 GB heap) | earlier session: 248 errors, none added (final run: 249, see below): the error list is identical to the run before this phase's code changes except for the 4 errors my first schema change caused and I fixed; no remaining error is in a file I edited except 2 `DeliveryEventInsert` errors in `delivery.repository.ts` that were there before (lines 4417 and 4533 earlier, 4418 and 4535 now). The brief said 245; 3 more were already present. |
| `node --test scripts/check-database-schema.test.mjs` | not re-run (checker not changed) |
| `vitest` tenant-keys test (`vitest.projects-db.config.ts src/db`) | 2 passed (after subject 1: 119 composite keys exercised) |
| Database suites, one at a time, `--maxWorkers=1`, parent execution variables unset, each through `eight76 heavy` | see "Final suite results" below |


## Migration 07: `20261126070000_tenant_keys_one_to_one` (reviewed in the finish session)

What it does: subjects 2 to 6 added `UNIQUE (tenant_id, parent_id)` to one-to-one child tables (Prisma needs the whole tenant-keyed relation to be unique), leaving the older single-column unique key beside it. Two unique indexes on one table break database-native upserts: `INSERT ... ON CONFLICT (parent_id)` raised on the other index (168 of 1,800 concurrent upserts failed on a local copy). Migration 07 drops the single-column key on six tables (`projects_run_cleanup_receipts.run_id`, `projects_execution_usage.execution_id`, `projects_project_development_policies.project_id`, `projects_docs_generated_sources.section_id`, `projects_project_billing.project_id`, and the extra `projects_github_project_configs (tenant_id, project_id)` unique), and makes `projects_github_project_configs` keyed by primary key `(tenant_id, project_id)`.

Why it is correct: the composite foreign key `(tenant_id, parent_id) -> parent (tenant_id, id)` ties each parent id to exactly one tenant, and parent ids are globally unique, so `UNIQUE (tenant_id, parent_id)` is exactly as strict as `UNIQUE (parent_id)`. Every `DROP CONSTRAINT/INDEX` uses `IF EXISTS`, so it is safe against the hand-named historical constraints. Left alone on purpose (unique key beside primary key, no upsert on them): `projects_execution_launch_provenance`, `projects_execution_runtime_bindings`, `projects_model_calls`, `projects_release_units`, `projects_github_repository_connections`.

Applied: `projects_rehearsal_db3` (the five single-column keys are gone, primary key is `(tenant_id, project_id)`) and the six suite databases (all at `20261126070000_tenant_keys_one_to_one`). Observed.

## Migrations match the schema (finish session)

Command (Prisma 7.9.1 has no `--shadow-database-url` flag; the shadow database comes from a scratch config outside the repository): `prisma migrate diff --config <scratch config> --from-migrations prisma/migrations --to-schema prisma/schema --script --exit-code`, shadow database a fresh empty scratch database on 127.0.0.1:55444. Observed.

Result: NOT empty, exit 2, 158 lines. The brief required an empty script, so this is reported rather than hidden. The same command on a pristine export of `git HEAD` (`git archive HEAD apps/api/prisma`) prints 182 lines, and every line of the current script is also in the `HEAD` script. So this phase added no drift and removed 24 lines of it. The remaining 158 lines are old drift: 23 index renames and 5 constraint renames (truncated or hand-written names that differ from Prisma's default names), 11 drop and re-add pairs of tenant foreign keys on docs teamspace tables, `projects_activity_events`, `projects_issue_sequences` and `projects_project_sources` (the migration history has them with a different definition from the schema), and 3 index drops (`projects_iclients_org_idx`, `projects_time_entries_tenant_approval_start_idx`, `projects_timesheets_tenant_user_status_idx`). I did not write a migration for them: it is not something this phase broke, and the brief says to fix only what the phase broke. Phase 4 should fold them into one cleanup migration.

## Final checks (observed, finish session)

| Check | Result |
|---|---|
| `pnpm check:database` | passed: "ok (176 known violations in the baseline)" |
| `prisma validate` (apps/api) | passed: "The schemas at prisma/schema are valid" (SetNull warnings are the intended `ON DELETE SET NULL (col)` cases) |
| tenant-keys test (`vitest.projects-db.config.ts src/db`) | 1 file, 2 passed, 0 failed |
| `tsc --noEmit` (apps/api, 6 GB heap) | 249 errors (248 known, one more). None is in a schema-related line of a file this phase edited except the 2 old `DeliveryEventInsert` errors in `delivery.repository.ts` (4423, 4540). The errors are in `delivery.plan-import.ts` (9), `delivery.decision-service.test.ts` (22), `delivery.status-cascade.ts`, `glossary.sync.test.ts` and `delivery.brief-review-fixes.routes.test.ts`, files that the concurrent Phase 8 worker is editing (`DecisionCaller`, `parsed.plan` null). The extra error is most likely one of those; I could not separate it because the tree changes under me. |

## Final suite results

| Suite (`--maxWorkers=1`) | Database | Files | Tests passed / failed / skipped | Failures cause |
|---|---|---|---|---|
| `test:plans-db` | plans_test | 3 passed | 23 / 0 / 0 | none |
| `test:docs-db` | docs_test | 6 passed | 46 / 0 / 0 | none |
| `test:issues-db` | issues_foundation_test | 2 failed, 2 passed | 2 / 19 / 0 | all 19: `projects/work-item-type-not-found`, the test database has no work item types; same on the pristine head copy (18 of 19 reproduced there, the other is in the same file) |
| `test:delivery-db` | delivery_test | 5 failed, 16 passed | 174 / 8 / 0 | see below |
| `test:releases-db` | projects_releases_test | 1 failed, 5 passed | 23 / 1 / 0 | `release-notes.integration.test.ts` inserts a `projects_verifications` row with `subject_type = 'release'`, rejected by `projects_verifications_subject_type_check`, which is in the committed migration `20261125120000_knowledge_state_checks`, not in this phase |
| `test:projects-db` | projects_foundation_test | 4 failed, 5 passed | 16 / 1 / 30 skipped | three files fail in `beforeAll` (`workflowState.findFirst` returns null, no seeded workflow state), and the Linear import goals test: `failureCount` 4 instead of 0; both reproduced on the pristine head copy. The tenant-keys test (2 tests) is among the passing ones |

Delivery failures (8): the model-guidance (2) and publication-refresh (1) tests, the reports tests (3, `ERR_MODULE_NOT_FOUND` for `src/server/scripts/backfill-execution-reports.ts`, a script path that does not exist), `binds a child once under its parent` (`['bound','conflict']`) and the ai-catalog test (`Unknown argument cacheWriteTokens` in `executionUsage.upsert`: `delivery.usage.ts`, unmodified, passes a field that only `UsageObservation` has). All eight fail on the pristine head copy too, with the same message (the ai-catalog and `binds a child` tests fail there as well).

Pristine comparison: a copy of the head database (`scratch_head3`, 238 migrations, none of this phase) with the same tree and the same 11 test files: 11 of 11 files fail there (53 failed, 27 passed, 30 skipped), a superset of the failures above (the new code expects the new `tenant_id` columns, so more tests fail on the old schema). The match is by cause message, not by exact test list; the one that does not prove independence by itself is `binds a child once under its parent` (the same test fails on the pristine copy, but its message there was not compared). A rerun of the first releases attempt hit "Operation lease or daemon connection lost" (heavy-check wrapper exit 75, infrastructure); the rerun above is the observed result.

I did not run the unit tests (`vitest run src`) in this session.

## What is left

- Phase 4: `WorkflowState` has two unique indexes, `@@unique([tenantId, id])` and the older `@@unique([id, tenantId])`; drop the old one. Other older composites that list the tenant column last were not rewritten.
- Phase 4: one cleanup migration for the 158-line `migrate diff` drift above (renames and the 11 foreign-key re-creations), so the diff is empty; plus the 167 `state-check` violations in `scripts/database-schema-baseline.json`, 5 timestamptz, 3 float, 1 integer-at.
- The two extension-table foreign keys without an index (`projects_change_orders.to_baseline`, `projects_client_requests.duplicate_of`) belong to the extension packages (decision D06).
- Pre-existing test failures listed above (work item type and workflow state seeding in the issues and projects suites, the `release` verification subject type, the reports backfill script path, `cacheWriteTokens`): not fixed here.
- Not re-run in this session: unit tests, `node --test scripts/check-database-schema.test.mjs`.
- Scratch `apps/api/vitest.tmp-head.config.ts` deleted: it was untracked and only used for the pristine-copy runs.
