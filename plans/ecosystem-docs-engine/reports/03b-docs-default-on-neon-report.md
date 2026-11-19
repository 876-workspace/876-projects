# Phase 3b Report: Docs on for every project, approval off

- Brief: `plans/ecosystem-docs-engine/briefs/03b-docs-default-on.md`
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Completed Phase 3b within the allowed scope: audited all runtime module and approval defaults across `apps/api` and `sdk`, wrote the idempotent Prisma backfill migration `apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql`, and added unit test coverage proving that a new project has docs enabled by default, approval off by default (publishing immediately after validation), and clients/delivery/time/finance remaining optional. All 5 targeted Vitest files (30 tests) pass, `prisma validate` passes, ESLint passes with 0 errors on touched files, and `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` reports 0 errors in any owned or touched file.

Important codebase-reality finding: both D07 runtime defaults were **already set** in the canonical SDK catalogs (`documentation` has `enabledByDefault: true` in `sdk/src/settings-catalog.ts`, and `docs.approval` has `default: 'off'` in `sdk/src/preferences/catalog.ts`), while `docs.project-config.ts` / `docs.project-config.repository.ts` own only category archetypes (`DocsProjectConfig`) and contain no approval setting. No redundant code changes were introduced into `docs.project-config.ts`, `docs.project-config.repository.ts`, or `module-state.service.ts`. Architectural mismatches between D07's wording and the current `sdk/**` / Core-entitlement model are documented in **Notes for the orchestrator**.

## Work performed

1. **Step 1 (Audit defaults for docs module enablement and approval):**
   - Inspected `apps/api/src/modules/docs/docs.project-config.ts`, `apps/api/src/modules/docs/docs.project-config.repository.ts`, `apps/api/prisma/schema/docs.prisma`, and `sdk/src/types/docs.ts`: confirmed `DocsProjectConfig` stores only `archetypes`, `categoryGroups`, `profile`, and `repoWrites` (`grep -rn "approval" apps/api/src/modules/docs/docs.project-config*.ts` returns 0 matches).
   - Traced docs approval to its actual owner: typed preference `docs.approval` in `sdk/src/preferences/catalog.ts:101-114` (`scopes: ['organization', 'team', 'project']`, `schema: z.enum(['off', 'on'])`, `default: 'off'`), persisted as sparse overrides in `preference_values`. Verified every API consumer (`apps/api/src/modules/docs/docs.units.repository.ts:186-192`, `apps/api/src/modules/docs/docs.unit-publication.repository.ts:251-286`, `apps/api/src/modules/projects/project-docs.service.ts:71-78`) defaults to `approvalEnabled = false` and publishes immediately after validation. Also verified `ProjectDevelopmentPolicy.docsSignoffPolicy` defaults to `'off'`.
   - Inspected `apps/api/src/modules/module-state/module-state.service.ts`, `module-state.repository.ts`, `apps/api/src/modules/software/software.repository.ts`, and `sdk/src/settings-catalog.ts`: confirmed the canonical module key is `'documentation'` (not `'docs'`), module state is **organization-scoped** (`projects_organization_modules`, keyed by `(tenant_id, module)`), and `PROJECTS_MODULE_CATALOG` already sets `enabledByDefault: true` for `'documentation'`. Verified `module-state.service.ts` resolves absence of an override row to `isEnabled: true`.
   - Verified existing tests in `apps/api/src/modules/module-state/module-state.test.ts` and `module-state.routes.test.ts` pass.
2. **Step 2 (Prisma backfill migration):**
   - Created `apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql`:
     - Removes redundant `is_enabled = TRUE` rows for `'documentation'` and legacy `'software'` in `projects_organization_modules` so absence owns the enabled catalog default, while preserving explicit `is_enabled = FALSE` disables.
     - Backfills `('documentation', TRUE)` into `projects_local_modules` for any existing `projects_local_organizations` row with no explicit `'documentation'` row (and no legacy `'software'` disable), using `ON CONFLICT ("organizationId", "key") DO NOTHING` for idempotency.
     - Documents why `preference_values` and `projects_docs_project_configs` are intentionally not populated with default rows (see **Decisions**).
   - Validated schema integrity with `pnpm --filter ./apps/api exec prisma validate`.
3. **Step 3 (New-project defaults tests):**
   - Created `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts` verifying:
     - A brand-new project with no persisted `DocsProjectConfig`, no `OrganizationModule` overrides, and no `PreferenceValue` overrides gets default `DocsProjectConfig`, has `documentation` enabled (`isEnabled: true, effective: true`), keeps `client-portal`, `delivery`, `time-tracking`, and `project-finance` optional (`optional: true`), resolves `docs.approval` to `'off'` (`source: 'default'`) through the real `preferences.resolveForProject` + `PREFERENCE_CATALOG`, and publishes validated units immediately via `writeBatch` with `approvalEnabled: false` (`status: 'draft'`, not `'awaiting-approval'`).
     - An explicit project-level `docs.approval = 'on'` override is honored (`approvalEnabled: true`, `status: 'awaiting-approval'`).
     - `docs.project-config.ts` archetype inference on missing rows, persisted config readback (without re-inferring), valid updates, and empty-archetype rejection.
   - Added a targeted D07 assertion in `apps/api/src/modules/module-state/module-state.test.ts` verifying `'documentation'` is enabled by default while `'client-portal'`, `'delivery'`, `'time-tracking'`, and `'project-finance'` remain `optional: true`.

## Changes

- `apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql` (created): Idempotent data backfill normalizing `projects_organization_modules` enabled rows (preserving explicit disables) and enabling `'documentation'` in `projects_local_modules` for local organizations without an explicit setting.
- `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts` (created): Unit test suite covering `docs.project-config.ts` behavior and end-to-end D07 defaults for a new project (docs module enabled, `docs.approval` default `'off'`, immediate unit publication after validation, explicit override precedence).
- `apps/api/src/modules/module-state/module-state.test.ts` (modified): Added test case asserting `'documentation'` is enabled by default (`isEnabled: true, effective: true`) while `'client-portal'`, `'delivery'`, `'time-tracking'`, and `'project-finance'` remain `optional: true`.

Unchanged owned files (verified already compliant):
- `apps/api/src/modules/docs/docs.project-config.ts`
- `apps/api/src/modules/docs/docs.project-config.repository.ts`
- `apps/api/src/modules/module-state/module-state.service.ts`

## Decisions

- **No parallel approval field on `DocsProjectConfig`:** `docs.approval` is already owned by the typed preferences system (`sdk/src/preferences/catalog.ts`, `apps/api/src/modules/preferences/`) with default `'off'`, and `docsProjectConfigSchema` is a `z.strictObject` in `sdk/src/types/docs.ts`. Adding an approval field to `docs.project-config.ts` would create a competing source of truth and break the strict SDK contract.
- **No project-scoped `'off'` rows inserted into `preference_values`:** Preference resolution uses `user > project > team > organization > default` (`sdk/src/preferences/resolver.ts`). Inserting project-level `docs.approval = 'off'` rows for existing projects would silently override explicit organization- or team-scoped `docs.approval = 'on'` settings and violate the sparse-override storage rule (`.agents/rules/module-settings.md`). Absence already resolves to `'off'`.
- **No empty rows inserted into `projects_docs_project_configs`:** `docs.project-config.ts` infers project archetypes from software capabilities and entities only when no `DocsProjectConfig` row exists (`const capabilities = row ? [] : ...`). Backfilling empty rows would disable automatic archetype inference for existing projects.
- **Preserve explicit disables in `migration.sql`:** Per Step 2 ("for every existing project that has no explicit setting"), explicit `is_enabled = FALSE` rows in `projects_organization_modules` and `enabled = FALSE` rows in `projects_local_modules` are untouched.

## Verification

| Command | Result | Status |
|---|---|---|
| `pnpm --filter ./apps/api prisma validate` | Failed (exit 1): `apps/api/package.json` has no `"prisma"` script; requires `exec` | observed |
| `pnpm --filter ./apps/api exec prisma validate` | Passed (exit 0): `The schemas at prisma/schema are valid` | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.project-config.test.ts src/modules/module-state/module-state.test.ts src/modules/module-state/module-state.routes.test.ts src/modules/docs/__tests__/docs.units.repository.test.ts src/modules/docs/__tests__/docs.unit-publication.repository.test.ts` | Passed (exit 0): 5 test files passed, 30 tests passed (0 failed) | observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` | Exit 2 with 266 pre-existing errors in 58 untouched files; **0 errors in all owned/touched files** (`docs.project-config*`, `module-state*`) verified via grep on full output | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/docs/__tests__/docs.project-config.test.ts src/modules/module-state/module-state.test.ts` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `/usr/local/bin/fleet-reap` | Exit 0: reported only `hz-main disk / at 90% (limit 85%)`; no leftover sessions or processes started by this worker | observed |
| DB-backed migration / integration tests (`pnpm --filter @876/projects-api test:delivery-db`, `test:docs-db`) | Not run (shared rules prohibit running migrations against shared databases) | not run |

## Out-of-scope edits

None. All edits are strictly inside the Brief's owned paths plus this report file (`plans/ecosystem-docs-engine/reports/03b-docs-default-on-neon-report.md`). No files in `apps/api/src/modules/delivery/**`, `plans/**` (other than this report), `workflows/**`, `sdk/**`, `cli/**`, `src/**`, or `mcp/**` were modified.

## Not done

- Did not modify `sdk/src/settings-catalog.ts` (explicitly off-limits `sdk/**` and already has `enabledByDefault: true` for `'documentation'`).
- Did not apply the Prisma migration against any database (prohibited by `00-shared-rules.md`; written as a migration file only).

## Notes for the orchestrator

1. **Module scope vs D07 wording ("per project"):** In `876-projects`, product modules (`projects_organization_modules` and `PROJECTS_MODULE_CATALOG`) are **organization-scoped**, not per-project. There is no per-project enabled-modules table or column on `Project`. Docs is already available on every project of any organization with `'documentation'` entitled and not disabled.
2. **`optional` flag and default states in `sdk/src/settings-catalog.ts` (`sdk/**`):**
   - Currently `sdk/src/settings-catalog.ts:7-8` defines:
     ```ts
     optional: module.key !== 'projects' && module.key !== 'issues',
     enabledByDefault: true,
     ```
   - That means `'documentation'` is already `enabledByDefault: true`, **but** still `optional: true` (an org admin can disable it via `PATCH /modules/documentation`), and all optional modules (`client-portal`, `delivery`, `time-tracking`, `project-finance`, etc.) also currently have `enabledByDefault: true`.
   - If D07 intends `'documentation'` to be **non-optional** (`optional: false`, alongside `'projects'` and `'issues'` so it cannot be disabled) — or intends `client-portal`, `delivery`, `time-tracking`, and `project-finance` to be `enabledByDefault: false` — that change must be made in `sdk/src/settings-catalog.ts` (plus `sdk/src/settings-catalog.test.ts` and `apps/api/src/modules/module-state/module-state.test.ts`), which was outside this worker's writable paths.
3. **Hosted commercial entitlements live in Core (`876`):** `module-state.service.ts` intersects organization module state with commercial entitlements resolved from Core (`resolveModuleEntitlements`), and deliberately never manufactures entitlement from organization state. In hosted mode, ensuring every existing organization has the `'documentation'` entitlement requires checking Core's `application_modules` / plan entitlements in the `876` monorepo (relevant for Phase 7 "docs enabled on every project"); this migration covers the Projects-owned `projects_organization_modules` and self-hosted `projects_local_modules` tables only.
4. **Disk space warning:** `fleet-reap` reported `hz-main disk / at 90% (limit 85%)`.


## Fix pass 1

Applied findings **F01**, **F02**, and **F03** from `plans/ecosystem-docs-engine/reports/03b-review.md` (**F04** left untouched for the orchestrator) and added a regression test that fails if the migration deletes any explicit enabled row.

### Changes by finding

- **F01 (Medium — remove destructive `DELETE` on `projects_organization_modules`):**
  - `apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql:1-37`: Deleted the `DELETE FROM "projects_organization_modules"` statement and its comment block (former lines 3–9) without replacing it with any `INSERT` or `UPDATE` on `projects_organization_modules`. Kept the header comment (`migration.sql:1-2`) and renumbered the remaining comment blocks `1.`, `2.`, `3.` (`migration.sql:3`, `migration.sql:26`, `migration.sql:34`).
  - `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts:1-2,345-475`: Added regression test `backfill migration preserves explicit enabled rows and enables docs for unset local orgs idempotently` using `node:sqlite` (`DatabaseSync(':memory:')`) that seeds explicit enabled `'documentation'` (`mod_doc_on`), explicit enabled legacy `'software'` (`mod_sw_on`), and explicit disabled `'documentation'` (`mod_doc_off`) rows in `projects_organization_modules` plus all local-org cases in `projects_local_organizations`/`projects_local_modules`, runs `migration.sql` twice, asserts every `projects_organization_modules` row (including `updated_by`, `created_at`, `updated_at`) is preserved untouched and `projects_local_modules` receives only the expected idempotent inserts, and statically asserts the stripped SQL contains no `DELETE`, `UPDATE`, or `TRUNCATE`. Confirmed **red** before applying F01 (failed with `mod_doc_on` and `mod_sw_on` missing) and **green** after applying F01.
- **F02 (Low — comment local-only scope, explain legacy `software` veto, and verify against a scratch DB):**
  - `apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql:5-7`: Clarified the legacy `software` disable clause (`module-state.service.ts` treats it as the historical docs veto) and added `-- Rows are inserted for local orgs only; org tables are untouched.` directly above `INSERT INTO "projects_local_modules"` (`migration.sql:8`).
  - Verified against two ephemeral scratch databases on the local loopback test Postgres container (`127.0.0.1:55438`, created and dropped with `DROP DATABASE ... WITH (FORCE)` immediately after each check; no shared database touched):
    1. Prisma 7 `prisma migrate diff` from `prisma/migrations` to `prisma/schema` replayed all migrations including `20261119010718_docs_default_on` cleanly (exit 0) with **zero diff** on `projects_local_modules`, `projects_local_organizations`, `projects_organization_modules`, `preference_values`, or `projects_docs_project_configs`.
    2. Direct `psql` execution of `migration.sql` twice against seeded tables produced `INSERT 0 2` then `INSERT 0 0`, preserving all 3 `projects_organization_modules` rows and yielding all 6 expected `projects_local_modules` rows.
- **F03 (Low — strengthen optional-module assertions and preference lookup check):**
  - `apps/api/src/modules/module-state/module-state.test.ts:73-87`: Added a comment noting D07 does not yet require `client-portal`, `delivery`, `time-tracking`, and `project-finance` to default off (`PROJECTS_MODULE_CATALOG` currently defaults them on) and asserted `expect(row).toMatchObject({ module: moduleKey, optional: true, isEnabled: true })`.
  - `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts:141`: Renamed `describe` block to `'D07 docs defaults and project config'`.
  - `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts:175-189`: Updated the matching optional-modules loop with the same comment and `isEnabled: true` assertion.
  - `apps/api/src/modules/docs/__tests__/docs.project-config.test.ts:217-230`: Cleared `mocks.preferencesRepo.listValues` before `unitsRepo.writeBatch` and added `expect(mocks.preferencesRepo.listValues).toHaveBeenCalled()` plus `expect(mocks.preferencesRepo.listValues).toHaveBeenCalledWith(TENANT.organizationId, expect.arrayContaining(['docs.approval']), { excludeUserIdsOtherThan: null })` in the default-approval test.

### Verification (Fix pass 1)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.project-config.test.ts` (pre-F01 red check) | Failed (exit 1): `4 passed, 1 failed` — new test caught deletion of `mod_doc_on` and `mod_sw_on` in `projects_organization_modules` | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.project-config.test.ts src/modules/module-state/module-state.test.ts src/modules/module-state/module-state.routes.test.ts src/modules/docs/__tests__/docs.units.repository.test.ts src/modules/docs/__tests__/docs.unit-publication.repository.test.ts` | Passed (exit 0): 5 test files passed, 31 tests passed (0 failed) | observed |
| `pnpm --filter ./apps/api exec prisma validate` | Passed (exit 0): `The schemas at prisma/schema are valid` | observed |
| `pnpm --filter ./apps/api exec prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema --shadow-database-url postgresql://postgres@127.0.0.1:55438/scratch_docs_default_on_3b` | Failed (exit 1): Prisma 7.9.1 CLI removed `--shadow-database-url` / renamed `--to-schema-datamodel` to `--to-schema` (`unknown or unexpected option: --shadow-database-url`) | observed |
| `pnpm --filter ./apps/api exec prisma migrate diff --config /tmp/prisma-scratch-3b.config.mjs --from-migrations prisma/migrations --to-schema prisma/schema` (ephemeral scratch DB `scratch_docs_default_on_3b` configured as `datasource.shadowDatabaseUrl`; temp config & DB removed on exit) | Passed (exit 0): applied all migrations including `20261119010718_docs_default_on` cleanly; zero diff on `projects_local_modules`, `projects_local_organizations`, `projects_organization_modules`, `preference_values`, or `projects_docs_project_configs` (only pre-existing index/FK naming drift on unrelated tables — see output below) | observed |
| `psql postgresql://postgres@127.0.0.1:55438/scratch_docs_default_on_pg_verify -v ON_ERROR_STOP=1 -f apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql` (run twice on ephemeral scratch DB seeded with explicit enabled/disabled org & local rows; DB dropped on exit) | Passed (exit 0): run 1 `INSERT 0 2`, run 2 `INSERT 0 0`; all 3 `projects_organization_modules` rows untouched; 6 expected `projects_local_modules` rows (`org_explicit_off`, `org_explicit_on`, `org_legacy_off`, `org_legacy_on` ×2, `org_unset`) | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/docs/__tests__/docs.project-config.test.ts src/modules/module-state/module-state.test.ts` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck 2>&1 \| grep -E "docs\.project-config\|module-state"` | Passed: `0 errors in owned/touched files` | observed |
| `/usr/local/bin/fleet-reap` | Passed (exit 0): clean, no leftover sessions, scratch DBs, or temp files | observed |

#### Scratch DB `prisma migrate diff` output (F02)

```text
Loaded Prisma config from ../../../../../tmp/prisma-scratch-3b.config.mjs.

[*] Changed the `projects_activity_events` table
  [-] Removed foreign key on columns (tenant_id)
  [+] Added foreign key on columns (tenant_id)

[*] Changed the `projects_agent_limit_snapshots` table
  [*] Renamed the foreign key "projects_agent_limit_snapshots_tenant_id_observed_on_machine_id" to "projects_agent_limit_snapshots_tenant_id_observed_on_machi_fkey"
  [*] Renamed index `projects_agent_limit_snapshots_tenant_id_harness_key_obser_idx` to `projects_agent_limit_snapshots_tenant_id_harness_key_observ_idx`

[*] Changed the `projects_cycles` table
  [*] Renamed the foreign key "projects_cycles_team_fkey" to "projects_cycles_tenant_id_team_id_fkey"

[*] Changed the `projects_daemon_commands` table
  [*] Renamed index `projects_daemon_commands_tenant_id_machine_id_status_expires_at` to `projects_daemon_commands_tenant_id_machine_id_status_expire_idx`
  [*] Renamed index `projects_daemon_commands_tenant_id_requested_by_execution_id_id` to `projects_daemon_commands_tenant_id_requested_by_execution_i_idx`

[*] Changed the `projects_decision_references` table
  [*] Renamed index `projects_decision_references_decision_id_target_type_target_id_` to `projects_decision_references_decision_id_target_type_target_key`
  [*] Renamed index `projects_decision_references_tenant_id_target_type_target_id_id` to `projects_decision_references_tenant_id_target_type_target_i_idx`

[*] Changed the `projects_docs_collector_snapshots` table
  [-] Removed foreign key on columns (source_id)
  [+] Added foreign key on columns (source_id)

[*] Changed the `projects_docs_page_teamspaces` table
  [-] Removed foreign key on columns (tenant_id, page_id)
  [-] Removed foreign key on columns (tenant_id, teamspace_id)
  [+] Added foreign key on columns (tenant_id, page_id)
  [+] Added foreign key on columns (tenant_id, teamspace_id)
  [*] Renamed index `projects_docs_page_teamspaces_navigation_idx` to `projects_docs_page_teamspaces_tenant_id_teamspace_id_page_i_idx`

[*] Changed the `projects_docs_publication_batches` table
  [-] Removed foreign key on columns (project_id)
  [-] Removed foreign key on columns (tenant_id)
  [+] Added foreign key on columns (tenant_id)
  [+] Added foreign key on columns (project_id)

[*] Changed the `projects_docs_requirement_resolutions` table
  [*] Renamed index `projects_docs_requirement_resolutions_tenant_id_run_id_requirem` to `projects_docs_requirement_resolutions_tenant_id_run_id_requ_key`

[*] Changed the `projects_docs_teamspace_group_bindings` table
  [-] Removed foreign key on columns (tenant_id, teamspace_id)
  [+] Added foreign key on columns (tenant_id, teamspace_id)
  [*] Renamed index `projects_docs_teamspace_group_bindings_group_status_idx` to `projects_docs_teamspace_group_bindings_tenant_id_org_group__idx`
  [*] Renamed index `projects_docs_teamspace_group_bindings_scope_key` to `projects_docs_teamspace_group_bindings_tenant_id_teamspace__key`

[*] Changed the `projects_docs_teamspace_membership_sources` table
  [-] Removed foreign key on columns (teamspace_membership_id)
  [+] Added foreign key on columns (teamspace_membership_id)
  [*] Renamed index `projects_docs_teamspace_membership_sources_membership_source_ke` to `projects_docs_teamspace_membership_sources_teamspace_member_key`
  [*] Renamed index `projects_docs_teamspace_membership_sources_source_idx` to `projects_docs_teamspace_membership_sources_source_type_sour_idx`

[*] Changed the `projects_docs_teamspace_memberships` table
  [-] Removed foreign key on columns (tenant_id, teamspace_id)
  [+] Added foreign key on columns (tenant_id, teamspace_id)
  [*] Renamed index `projects_docs_teamspace_memberships_teamspace_id_membership_id_` to `projects_docs_teamspace_memberships_teamspace_id_membership_key`
  [*] Renamed index `projects_docs_teamspace_memberships_tenant_membership_status_id` to `projects_docs_teamspace_memberships_tenant_id_membership_id_idx`

[*] Changed the `projects_docs_teamspace_team_bindings` table
  [-] Removed foreign key on columns (tenant_id, team_id)
  [-] Removed foreign key on columns (tenant_id, teamspace_id)
  [+] Added foreign key on columns (tenant_id, teamspace_id)
  [+] Added foreign key on columns (tenant_id, team_id)
  [*] Renamed index `projects_docs_teamspace_team_bindings_scope_key` to `projects_docs_teamspace_team_bindings_teamspace_id_team_id_key`
  [*] Renamed index `projects_docs_teamspace_team_bindings_team_status_idx` to `projects_docs_teamspace_team_bindings_tenant_id_team_id_sta_idx`

[*] Changed the `projects_docs_teamspaces` table
  [-] Removed foreign key on columns (tenant_id)
  [+] Added foreign key on columns (tenant_id)
  [*] Renamed index `projects_docs_teamspaces_tenant_status_name_idx` to `projects_docs_teamspaces_tenant_id_status_name_idx`

[*] Changed the `projects_execution_notices` table
  [*] Renamed index `projects_execution_notices_tenant_id_recipient_execution_id_see` to `projects_execution_notices_tenant_id_recipient_execution_id_idx`

[*] Changed the `projects_execution_runtime_bindings` table
  [*] Renamed index `projects_execution_runtime_bindings_runtime_status_heartbeat_at` to `projects_execution_runtime_bindings_runtime_status_heartbea_idx`

[*] Changed the `projects_github_smart_commit_executions` table
  [*] Renamed index `projects_github_smart_commit_executions_tenant_id_commit_sha_is` to `projects_github_smart_commit_executions_tenant_id_commit_sh_key`

[*] Changed the `projects_github_team_new_claims` table
  [*] Renamed index `projects_github_team_new_claims_tenant_id_repository_id_pull_re` to `projects_github_team_new_claims_tenant_id_repository_id_pul_key`

[*] Changed the `projects_integration_clients` table
  [-] Removed index on columns (organization_id)

[*] Changed the `projects_issue_sequences` table
  [-] Removed foreign key on columns (tenant_id)
  [+] Added foreign key on columns (tenant_id)

[*] Changed the `projects_plan_associations` table
  [*] Renamed index `projects_plan_associations_plan_id_target_type_target_id_relati` to `projects_plan_associations_plan_id_target_type_target_id_re_key`
  [*] Renamed index `projects_plan_associations_tenant_id_project_id_target_type_tar` to `projects_plan_associations_tenant_id_project_id_target_type_idx`

[*] Changed the `projects_project_dependencies` table
  [*] Renamed the foreign key "projects_project_dependencies_tenant_id_blocked_by_project_id_f" to "projects_project_dependencies_tenant_id_blocked_by_project_fkey"
  [*] Renamed index `projects_project_dependencies_tenant_id_blocked_by_project_id_i` to `projects_project_dependencies_tenant_id_blocked_by_project__idx`

[*] Changed the `projects_project_sources` table
  [-] Removed foreign key on columns (project_id)
  [-] Removed foreign key on columns (tenant_id)
  [+] Added foreign key on columns (tenant_id)
  [+] Added foreign key on columns (project_id)

[*] Changed the `projects_team_cycle_settings` table
  [*] Renamed the foreign key "projects_team_cycle_settings_team_fkey" to "projects_team_cycle_settings_tenant_id_team_id_fkey"

[*] Changed the `projects_team_issue_template_defaults` table
  [*] Renamed the foreign key "projects_team_issue_template_defaults_team_fkey" to "projects_team_issue_template_defaults_tenant_id_team_id_fkey"

[*] Changed the `projects_time_entries` table
  [-] Removed index on columns (tenant_id, approval_status, started_at)

[*] Changed the `projects_timesheets` table
  [-] Removed index on columns (tenant_id, user_id, status)
```
