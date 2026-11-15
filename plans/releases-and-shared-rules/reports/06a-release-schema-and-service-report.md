# Report: 06a release schema and service

## 1. Result

**Partial.** (The full API suite has 6 failures in files outside this phase; see Checks.) The schema, migration (with the data step), services, routes, errors, permissions catalog entries, the
`releases.requireStandardsCheck` preference and the tests are in place and pass. Three things are not complete:
the role mapping for the new permissions is not in this repository (Core owns role grants), the standards-check
lookup does not exist yet (Phase 15), and the web, SDK and MCP callers of the old Release shape were not updated
(not in this brief). Nothing was committed, pushed or deployed.

## 2. Changes

- `apps/api/prisma/schema/release.prisma`: `ReleaseUnit` (with `notesTemplate`), extended `Release`, `ChangeEntry`, `Deployment`.
- `apps/api/prisma/schema/{tenant,project,software,delivery}.prisma`: back-relations only.
- `apps/api/prisma/migrations/20261115170000_release_units_and_deployments/migration.sql`: structure plus the data step.
- `apps/api/src/platform/ids.ts`: prefixes `relu_`, `chg_`, `dep_`.
- `apps/api/src/http/errors.ts`: the seven release/deployment errors from `guidance/mcp-tools.md` (exact text); removed `projects/release-name-taken`; added four errors without guidance text (see section 5).
- `apps/api/src/http/routes.ts`: mounts `release-units`, `release-changes`, `deployments` under a Project.
- `apps/api/src/modules/releases/release-versions.ts`: pure version, proposal and transition rules.
- `.../releases.schemas.ts`, `releases.serializers.ts`, `releases.activity.ts`: typed artifact, bill of materials, `deployConfig` (smoke, `migrationGlobs`), new event types.
- `.../releases.repository.ts`, `release-units.repository.ts`, `change-entries.repository.ts`, `deployments.repository.ts`: persistence (revision compare-and-set on writes).
- `.../releases.service.ts`: create, prepare, retrieve, list, update (transitions, immutability, publish checks), remove, page.
- `.../release-units.service.ts`: units CRUD, `consumers`, `behindCount`, `breakingAvailable`, `breakingAvailableFor`.
- `.../change-entries.service.ts`: create, `pending`. `.../deployments.service.ts`: record, `currentVersion`.
- `.../release-standards.ts`: stub for the standards-check lookup (TODO).
- `.../releases.controller.ts`, `releases.routes.ts`, `index.ts`: routes, publish/promote permission checks.
- `sdk/src/product/permissions.ts`: modules `releases` (`manage`, `publish`) and `deployments` (`record`, `promote`).
- `sdk/src/preferences/{catalog,definitions}.ts`: `releases.requireStandardsCheck` (default `false`), group `releases`.
- Tests: `releases/__tests__/{releases.service.test,release-versions.test,releases.integration.test,release-migration.integration.test}.ts`, `sdk/.../catalogs.projects.test.ts`, `sdk/.../catalog.test.ts`; `apps/api/vitest.releases-db.config.ts` and a `test:releases-db` script.

## 3. Checks

- `cd apps/api && npx vitest run src/modules/releases` → 2 files, 33 tests passed → observed.
- `cd apps/api && npx vitest run --config vitest.releases-db.config.ts` (throwaway DB `projects_releases_test` on the test container, all migrations applied) → 2 files, 8 tests passed → observed. Covers the migration data step, prepare → candidate → released → deploy, derived reads across two Projects with a `consumes` relation, and scenario I.
- `cd sdk && npx vitest run src/shared/core/access src/preferences src/product.test.ts` → 4 files, 39 tests passed → observed.
- Migration applied by hand to a scratch database seeded with legacy rows, then `prisma migrate diff` against the schema → no remaining difference for the release tables → observed.
- `cd apps/api && npx vitest run` (full unit suite) → 473 files: 421 passed, 49 skipped, 3 failed; 5288 tests passed, 6 failed → observed. The failures are not in files this phase touched: `module-boundaries.test.ts` (3: `delivery.context-service.ts` imports a repository, `plans/index.ts` re-exports one, `software.repository.ts` queries a Docs table) and `preferences.service.test.ts` (3 tests expect 28 definitions; the catalog has 33, 32 before my one addition, so the count was already stale). I did not change them.
- `tsc` for `apps/api`, the web app and `sdk` → not-run (out of memory on this host, per the shared rules).
- MCP typecheck → not-run (no MCP file changed).

## 4. Deviations

- **Role mapping not applied.** The Projects permission catalog is defined here (`sdk/src/product/permissions.ts`), but which roles hold which permission is granted by Core's role records, not this repository. I added the four permissions to the catalog only. For Core: `releases.manage` and `deployments.record` follow `projects.edit`; `releases.publish` and `deployments.promote` go only to roles that hold Project admin rights (admin, super-admin).
- **Route guards.** Release and unit writes require `releases.manage`; moving a Release to `released` or `withdrawn` also requires `releases.publish`, and a production Deployment also requires `deployments.promote`. The second checks happen in the controller from `x-actor-permissions` (absent header = first-party service call). Reads stay `projects.view`.
- **Release page payload.** `deployments` stays the development-link list the web page reads; the new Deployment records are `deploymentRecords`, and `changeEntries` is added.
- **Version in the create body.** `version` is required on create; `prepare` proposes it. A stale `expectedRevision` is required on update and delete.
- **Migration key clash.** If a Project already has a Software entity keyed with its slug, the generated entity gets `<slug>-release`.
- **Migration versions.** Names that parse as `0.x.y` are kept; duplicates and everything else (including `1.x`) become `0.0.<n>`, numbered above any parsed `0.0.x` of the same Project so nothing collides.
- **Prisma migration.** `migrate dev --create-only` needs a terminal, so the SQL was written by hand from `migrate diff` output (which also contained unrelated drift, left out).
- **Standards check.** With the preference on and no lookup, publishing is blocked (a missing check counts as not clean).

## 5. TODO(guidance)

- `sdk/src/preferences/catalog.ts`: label and description for `releases.requireStandardsCheck`.
- `apps/api/src/modules/releases/release-standards.ts`: Phase 15 standards-check lookup.
- `apps/api/src/http/errors.ts`, messages with no guidance text: `projects/release-revision-conflict`, `projects/release-transition-invalid`, `projects/release-publish-incomplete`, `projects/release-unit-taken`.

## 6. Findings (not fixed)

- `sdk/src/resources/releases.ts`, the web Release pages and any MCP tool still use the old Release shape (`planned | released | archived`, unique `name`, no `version`, DELETE without a body). They need the Phase 06b/06d update.
- The migration creates one Software entity per Project that has Releases; units for other Projects are created with `POST release-units`.
- The test container `876-projects-issues-test-postgres` was stopped and had to be started.
