# Phase 04 Report — Monorepo v0 Cleanup and `versions.md`

## Result

Completed all Phase 04 tasks in `876-releases-wt` (branch `feat/releases-and-shared-rules`) and mirrored the shared `@876/core` provisioning type updates in `876-projects` (branch `feature/releases-and-shared-rules`). No commits, pushes, merges, or deployments were performed.

## Changes

### 1. Provisioning manifest format version (`1` -> `0`) & `"v1"` wording cleanup

- **Core & Community SDK mirror contracts**:
  - `packages/core/src/types/provisioning.ts` and `packages/core/src/types/provisioning-policy.ts`: changed `manifest_version` literal types (`1` / `?: 1` -> `0` / `?: 0`) on `ProvisioningManifestRevision`, `ProvisioningManifest`, `ProvisioningDraftReplaceParams`, `ProvisioningCatalog`, and `ProvisioningRun`, and removed `"permanent provisioning manifest v1 protocol"` / `"manifest-v1 protocol"` / `"manifest v1"` wording.
  - Mirrored identically in `/root/projects/876-projects/sdk/src/shared/core/types/provisioning.ts` and `/root/projects/876-projects/sdk/src/shared/core/types/provisioning-policy.ts`.
- **Shared platform, server & hosted providers**:
  - `packages/server/src/finance-provisioning/index.ts`: `FINANCE_PROVISIONING_MANIFEST_VERSION = 0 as const`; updated `packages/server/src/finance-provisioning/index.test.ts` (`manifestVersion: 0`).
  - `packages/platform/src/resources/provisioning.ts` and `packages/projects-hosted/src/providers/workspace/lib/platform/resources/provisioning.ts`: replaced `manifest-v1` JSDoc wording with `provisioning manifest`.
  - `packages/platform/src/resources/apps.test.ts` and `packages/platform/src/resources/provisioning-application-profiles.test.ts`: updated fixtures/test name from `1` / `manifest-v1` to `0` / `provisioning manifest`.
- **Prisma schema & migration (`apps/api`)**:
  - `apps/api/prisma/schema/provisioning-manifest.prisma` and `apps/api/prisma/schema/provisioning-run.prisma`: updated `@default(1)` to `@default(0)` on `manifestVersion`.
  - Created `apps/api/prisma/migrations/20261115163003_provisioning_manifest_version_0/migration.sql`, updating `"provisioning_manifests"` and `"provisioning_runs"` rows where `"manifest_version" <> 0` to `0` before altering both column defaults to `0` (`ALTER TABLE ... ALTER COLUMN "manifest_version" SET DEFAULT 0`).
  - `apps/api/prisma/migrations/migration_lock.toml`: standard Prisma header comments added during migration generation (`provider = "postgresql"` unchanged).
- **`apps/api` runtime, import script & handoff JSON**:
  - `apps/api/scripts/import-provisioning.ts` and `docs/handoff/data/2026-08-31-provisioning-defaults.v1.json`: updated `"manifest_version"` / `manifest_version` from `1` to `0`.
  - `apps/api/src/modules/provisioning/provisioning.schemas.ts`: updated `z.literal(1).default(1)` to `z.literal(0).default(0)`.
  - `apps/api/src/modules/provisioning/provisioning-import.schemas.ts`: updated `z.literal(1)` to `z.literal(0)`.
  - `apps/api/src/modules/provisioning/provisioning.serializers.ts`, `provisioning.repository.ts`, `provisioning.service.ts`, `provisioning-resource.service.ts`, `application-provisioning-profile.service.ts`, `provisioning-import.builders.ts`, and `provisioning-import-verification.service.ts`: updated `manifest_version` / `manifestVersion` defaults and literals from `1` to `0`.
  - `apps/api/src/modules/provisioning/provisioning-setup-policy.routes.ts`: replaced `"manifest-v1 finance configuration"` route description wording with `"provisioning manifest finance configuration"`.
  - `apps/api/src/services/provisioning-catalog.ts`, `provisioning-catalog.types.ts`, `finance-provisioning.ts`, and `finance-provisioning.repository.ts`: updated `manifestVersion` type/defaults/payloads from `1` to `0` and removed `"manifest-v1"` comments.
- **`apps/api`, `apps/billing-api`, and `apps/console` tests & UI client**:
  - Renamed `apps/api/src/modules/provisioning/__tests__/provisioning-application-default-compat.test.ts` to `apps/api/src/modules/provisioning/__tests__/provisioning-application-default-target.test.ts`, added a descriptive first-line comment, updated the `describe` label, and changed `manifestVersion: 1` -> `0`.
  - Updated `1` -> `0` and `"manifest v1"` / `"v1-shaped"` descriptions across `apps/api/src/modules/provisioning/__tests__/{application-provisioning-profile.routes.test.ts,provisioning-finance-scopes.schemas.test.ts,provisioning-import-verification.service.test.ts,provisioning-import.idempotency.test.ts,provisioning-import.service.test.ts,provisioning-import.test.ts,provisioning-resource.service.test.ts,provisioning-run-audit.test.ts,provisioning-run-fencing.test.ts,provisioning-setups.test.ts}`, `apps/api/src/services/__tests__/finance-provisioning.test.ts`, and `apps/api/src/workers/__tests__/finance-provisioning-wire.integration.test.ts`.
  - Updated `apps/billing-api/src/modules/finance-connections/__tests__/finance-connections.{repository,routes,service}.test.ts` (`manifestVersion: 0`).
  - Updated `apps/console/src/features/provisioning/finance-provisioning-utils.ts`, `apps/console/src/features/provisioning/finance-provisioning-utils.test.ts`, `apps/console/src/features/provisioning/components/finance-provisioning-editor.test.tsx`, and `apps/console/src/lib/client/provisioning-setups.ts`.
- **Docs**:
  - Updated `docs/tenant-provisioning.md`, `docs/architecture/{003-provisioning-manifest-v1.md,004-standardized-organization-onboarding.md,007-provisioning-runs-and-app-materializers.md,008-provisioning-console-and-package-boundaries.md,015-provisioning-setups.md,021-application-provisioning-profiles.md}`, and `docs/handoff/2026-08-31-provisioning-{app-profiles-handoff,app-profiles-tracker,phase-1-final-status,phase-1,phase-2-tracker}.md` to use `manifest_version: 0` / `protocol version 0` / `"provisioning manifest"` wording.

### 2. Report definition `version` annotation (`@876/core`)

- `packages/core/src/reports/definition.ts`: added `// revision of this definition, not a format version` directly above `version: z.number().int().positive()` inside `reportDefinitionSchema`.

### 3. Feature flag renames (`@876/core` tests)

- `packages/core/src/access/context.security.test.ts`: renamed `crm_v2` -> `crm_requests`.
- `packages/core/src/access/context.test.ts`: renamed `console_search_bar_v2` test fixture to `console_search_bar` and adjusted the prefix-check argument from `'console_search_bar'` to `'console_search'` to preserve strict-prefix mismatch coverage.

### 4. `.agents/rules/versions.md` replacement & index routing

- Installed `/root/projects/876-projects/plans/releases-and-shared-rules/guidance/rule-versions.md` verbatim as `.agents/rules/versions.md` in `/root/projects/876-releases-wt` (`diff -u` confirmed identical contents) and removed `.agents/rules/unversioned-defaults.md`.
- Updated `.agents/rules/identity/index.md` and `.agents/rules/module-settings.md` to reference `versions.md` instead of `unversioned-defaults.md`.
- Added the routing row for `versions.md` to `.agents/rules/code/index.md`.

## Checks

All checks below ran after final code/rule/doc edits (except `NODE_OPTIONS=--max-old-space-size=4096 tsc --noEmit` in `876-projects/sdk` and final `grep`, which ran immediately afterward with no intervening edits):

- `pnpm check:instructions` (in `/root/projects/876-releases-wt`): **passed** (`Instruction hygiene passed: 66 rule files, 7 indexes, 10 local instruction files`).
- `node --test scripts/check-instructions.test.mjs` (in `/root/projects/876-releases-wt`): **passed** (`12` tests, `12` passed, `0` failed).
- `grep -rn --exclude-dir=node_modules --exclude-dir=.turbo --exclude-dir=.next "manifest_version: 1\|manifest-v1\|v1 protocol" apps packages docs` (in `/root/projects/876-releases-wt`): **passed** (`0` matches).
- `git grep -n -i -E "manifest_version: 1|manifest_version = 1|manifestVersion: 1|manifest-v1|v1 protocol|manifest v1|crm_v2|console_search_bar_v2" -- apps packages docs ':(exclude)apps/api/prisma/migrations'`: **passed** (`0` matches).
- Scratch DB migration creation & deployment (ephemeral `postgres:18` Docker container `v0-scratch-migrate-pg` on `127.0.0.1:55499`, stopped/removed after check):
  - `ALLOW_MIGRATE_DEV=1 DIRECT_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55499/scratch" pnpm --filter @876/api db:migrate --create-only --name provisioning_manifest_version_0` generated `20261115163003_provisioning_manifest_version_0`.
  - After trimming unrelated baseline-drift statements from `migration.sql`, `DIRECT_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55499/scratch" pnpm --filter @876/api db:deploy` applied `20261115163003_provisioning_manifest_version_0` cleanly, and `information_schema.columns` confirmed `column_default = 0` on both `provisioning_manifests.manifest_version` and `provisioning_runs.manifest_version`.
- `pnpm --filter @876/core test`: **passed** (`97` test files, `2158` tests passed).
- `pnpm --filter @876/server test`: **passed** (`3` test files, `17` tests passed).
- `pnpm --filter @876/platform test`: **passed** (`19` test files, `140` tests passed).
- `pnpm --filter @876/api exec vitest run src/modules/provisioning src/services/__tests__/finance-provisioning.test.ts src/workers/__tests__/finance-provisioning-wire.integration.test.ts`: **passed** (`23` test files, `231` tests passed). *(An earlier broader `pnpm --filter @876/api exec vitest run provisioning` ran `39` files: `36` files [`475` tests] passed and `3` unrelated files [`31` tests] failed on pre-existing test issues — see Findings.)*
- `pnpm --filter @876/billing-api generate && pnpm --filter @876/billing-api exec vitest run finance-connections`: **passed** (`3` test files, `45` tests passed). *(Note: running `pnpm --filter @876/billing-api test -- finance-connections` prior to Prisma client generation passed `--` to Vitest and executed the entire `269`-file suite un-filtered, hitting `135` failed files due to the missing generated Prisma client and `1` pre-existing invoice clone test failure.)*
- `pnpm --filter @876/console-app exec vitest run provisioning`: **passed** (`14` test files, `52` tests passed).
- `pnpm --dir /root/projects/876-projects/sdk exec vitest run host-contracts provisioning`: **passed** (`1` test file — `src/host-contracts/platform.test.ts`, `3` tests passed). *(An earlier unfiltered `test -- provisioning host-contracts` run hit `6` pre-existing failing files / `21` failed tests out of `216` files in the dirty Community checkout — see Findings.)*
- Typechecks:
  - `pnpm --filter @876/server typecheck`: **passed**.
  - `pnpm --filter @876/platform typecheck`: **passed**.
  - `pnpm --filter @876/api typecheck`: **passed**.
  - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/billing-api typecheck`: **passed** *(default 2 GB heap OOM'd earlier)*.
  - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/console-app typecheck`: **passed**.
  - `pnpm --filter @876/core typecheck`: exited `2` with `10` pre-existing errors in `9` `src/access/*.test.ts` files (`addons` missing/optional on `AccessContext` mocks); `0` errors in edited files (`types/provisioning*.ts`, `reports/definition.ts`, `access/context*.test.ts`).
  - `pnpm --filter @876/projects-hosted typecheck`: exited `2` with `142` pre-existing errors in sibling `packages/projects-*` missing generated Prisma clients and `src/extensions/phase04-sdk.test.ts`; `0` errors in `providers/workspace/lib/platform/resources/provisioning.ts`.
  - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --dir /root/projects/876-projects/sdk typecheck`: exited `2` with `1` pre-existing error in `src/resources/reviews.test.ts:83`; `0` errors in `src/shared/core/types/` *(default 2 GB heap OOM'd earlier)*.

## Deviations

1. **Community workspace path**: `04-monorepo-v0.md` names `/root/projects/876-projects-release-plan`, which does not exist in this environment; per `00-shared-rules.md`, the Community mirror edits and this report were applied in `/root/projects/876-projects` on branch `feature/releases-and-shared-rules`.
2. **Prisma migration scope trimmed**: `db:migrate --create-only` against an ephemeral database emitted pre-existing drift statements (dropping columns/constraints/indexes on `organizations`, `prices`, `subscriptions`, `users`, `credit_union_branches`, `employee_profiles`, `org_positions`, `org_access_policies`). Those unrelated statements were removed so `20261115163003_provisioning_manifest_version_0/migration.sql` contains only the two `UPDATE` backfills and two `ALTER TABLE ... ALTER COLUMN "manifest_version" SET DEFAULT 0` statements.
3. **pnpm v11 `--` filter behavior**: passing `-- <pattern>` to `pnpm test` forwards `--` directly to Vitest and disables filename filtering, so targeted test runs used `pnpm --filter ... exec vitest run <pattern>` instead.
4. **`apps/api` full provisioning-substring suite**: running the pattern `provisioning` also matched `src/services/__tests__/provisioning-advanced.test.ts`, `src/services/__tests__/provisioning.test.ts`, and `src/modules/organizations/__tests__/identity-provisioning.test.ts`, which failed on pre-existing issues unrelated to manifest versions; all `23` manifest/finance-provisioning test files under `src/modules/provisioning`, `src/services/__tests__/finance-provisioning.test.ts`, and `src/workers/__tests__/finance-provisioning-wire.integration.test.ts` passed (`231/231`).
5. **Multi-statement scratch row seed rollback**: in the ephemeral container check before `db:deploy`, the `psql -c` test seed referencing `organizations.currency_code = 'JMD'` hit an FK violation against an empty `currencies` table, rolling back that single `-c` transaction; `db:deploy` succeeded cleanly, verifying `column_default = 0` on both tables over 0 existing rows.

## TODO(guidance)

None. `.agents/rules/versions.md` uses the exact text of `plans/releases-and-shared-rules/guidance/rule-versions.md` without inventing agent-facing wording.

## Findings

Out-of-scope items observed and left untouched per `00-shared-rules.md`:

1. **Community SDK host contract & vendored tarball**: `/root/projects/876-projects/sdk/src/host-contracts/platform.ts:204` (`provisioningManifestRevisionProjectionSchema`) still specifies `manifest_version: z.literal(1)`, and `876-releases-wt/vendor/projects-sdk/projects-sdk-82aa709783078b0b.tgz` (pinned in `projects/pin.json`) packages the prior SDK build for `@876/projects-hosted`. These should align to `0` together with the Community SDK release.
2. **`FINANCE_PROVISIONING_CONTRACT_VERSION`**: `packages/server/src/finance-provisioning/index.ts` and `apps/api/src/services/finance-provisioning.ts` define `FINANCE_PROVISIONING_CONTRACT_VERSION = 1` (`contractVersion: 1`) on the `finance_connection.ensure` wire envelope, distinct from `manifestVersion` (`0`) and outside `04-monorepo-v0.md`'s manifest version scope.
3. **Pre-existing dirty state in `/root/projects/876-projects`**: branch `feature/releases-and-shared-rules` in `/root/projects/876-projects` already had uncommitted modifications outside `sdk/src/shared/core/types/` (`cli/`, `mcp/`, `apps/`, `docs/`, `.agents/rules/`, and other `sdk/` files), along with `1` pre-existing `tsc` error in `sdk/src/resources/reviews.test.ts:83` and `21` unfiltered Vitest failures (timeouts and `x-projects-client` / `x-projects-client-version` header assertions).
4. **Pre-existing test/typecheck failures in `/root/projects/876-releases-wt`**:
   - `apps/api/src/services/__tests__/provisioning-advanced.test.ts` (`20` failed: mocked `$transaction` omits `subscription`) and `apps/api/src/services/__tests__/provisioning.test.ts` (`9` failed: mocked `prisma` omits `$transaction`).
   - `apps/api/src/modules/organizations/__tests__/identity-provisioning.test.ts` (`2` failed on `POST /organizations/:org_id/identity/invite` returning `500`).
   - `packages/core/src/access/*.test.ts` (`10` `tsc` errors across `9` files for `addons` on `AccessContext` test helpers).
   - `packages/projects-*` missing generated Prisma clients (`142` errors in `@876/projects-hosted typecheck`, including `src/extensions/phase04-sdk.test.ts`).
   - `apps/billing-api/src/modules/documents/repositories/invoices/clone.test.ts` (`billingProjectId` assertion mismatch seen during the initial unfiltered run).
