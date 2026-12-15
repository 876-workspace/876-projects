# Switch advanced modules off by default for new organizations

## Objective

A new organization starts with the seven advanced modules off; every existing organization keeps them on unless it already turned one off. Settings → Modules groups modules by tier and explains unavailable ones.

Tracking: Issue PROJ-824; plan "Product modules and simplified navigation", Phase 3; Branch: `feat/product-modules/phase-3` → pull request into `feat/product-modules-and-navigation`.

## Read first

Decisions D02, D05, D07. Phase 1 and 2 reports. Code:

- `sdk/src/product/modules.ts` (defaults set in Phase 1)
- `apps/api/src/modules/module-state/module-state.repository.ts:9-34` (rows are stored only when they differ from the default)
- `apps/api/prisma/schema/delivery.prisma:1354` (`OrganizationModule`, table `projects_organization_modules`, unique `(tenant_id, module)`)
- Pattern: `apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql` (data migration for module defaults)
- `src/app/(app)/settings/modules/page.tsx`, `_lib/module-row-status.ts`, `_lib/module-setup-status.ts` and their tests
- `apps/api/src/platform/ids.ts:251` (`generateId`: prefix plus `uuidv7Hex()`; prefix for `organizationModule` is `orgmod_`)

## Requirements

### 1. Defaults (`sdk/src/product/modules.ts`)

Set `enabledByDefault: false` on `fleet`, `ai-usage`, `ai-catalog`, `code`, `delivery-library`, `client-portal`, `project-finance`. Nothing else changes.

### 2. Migration `apps/api/prisma/migrations/20261216000000_lean_module_defaults/migration.sql`

```sql
-- Product modules plan D05: keep advanced modules on for organizations that
-- exist before the defaults change; new organizations start with them off.
INSERT INTO "projects_organization_modules"
  ("id", "tenant_id", "module", "is_enabled", "updated_by", "created_at", "updated_at")
SELECT
  'orgmod_' || replace(gen_random_uuid()::text, '-', ''),
  t."id", m.module, TRUE, NULL,
  EXTRACT(EPOCH FROM now())::bigint, EXTRACT(EPOCH FROM now())::bigint
FROM "projects_tenants" t
CROSS JOIN (VALUES ('fleet'), ('ai-usage'), ('ai-catalog'), ('code'),
                   ('delivery-library'), ('client-portal'), ('project-finance')) AS m(module)
ON CONFLICT ("tenant_id", "module") DO NOTHING;

-- Phase 1 removed the legacy rule that a disabled `software` row disables
-- Documentation. Carry each such row over, then delete the legacy rows.
INSERT INTO "projects_organization_modules"
  ("id", "tenant_id", "module", "is_enabled", "updated_by", "created_at", "updated_at")
SELECT
  'orgmod_' || replace(gen_random_uuid()::text, '-', ''),
  s."tenant_id", 'documentation', FALSE, s."updated_by", s."created_at", s."updated_at"
FROM "projects_organization_modules" s
WHERE s."module" = 'software' AND s."is_enabled" = FALSE
ON CONFLICT ("tenant_id", "module") DO NOTHING;

DELETE FROM "projects_organization_modules" WHERE "module" = 'software';
```

Check the real column names in the schema and the tenants table name (`grep -n "@@map" apps/api/prisma/schema/tenant*.prisma`) before writing; adjust the SQL to them. The id format differs from `uuidv7Hex()` (random, not time-ordered); that is acceptable for these rows, and the report says so.

### 3. Settings → Modules (`src/app/(app)/settings/modules/page.tsx`)

- Group rows under three headings in this order: "Core", "Standard", "Advanced" (from `state.tier`). Keep the existing row component.
- `resolveModuleRowStatus` takes the state's `reason` and returns:

| reason | Row status label | Action |
| --- | --- | --- |
| `null` | Enabled | `disable` unless tier is `core` |
| `disabled` | Disabled | `enable` |
| `dependency-off` | "Needs {label of first dependency}" | none |
| `capability-missing` | "Not available on this install" | none |
| `not-entitled` | Not in plan | none |

- Turning a module off that others depend on is allowed; the dependants become `dependency-off`. Show a one-line note under the row: "Also hides {labels of dependants}." when any effective module depends on it.

### 4. Provisioning

No change: a tenant created after the migration has no rows, so it reads the new defaults. Confirm `apps/api/src/modules/tenants/tenants.service.ts:126` (`ensure`) writes no module rows.

## Constraints

- The migration only inserts and deletes module override rows; no schema change. Dev and production share the database, so it must be safe to apply to production as written.
- No layout change beyond the three groups and the reason text; use existing design-system components.

## Out of scope

- Removing any module's code or data.
- The 876 repository (Phase 4).

## Verification

| Check | How |
| --- | --- |
| Migration on a scratch database | `pnpm --filter @876/projects-api exec prisma migrate deploy` against a disposable local database with two tenants (one with `software` disabled); then query `projects_organization_modules`. Report the before and after rows. If no database is available, say so; the orchestrator runs it. |
| `module-state.test.ts` | a tenant with no rows: the seven modules are `disabled`; a tenant with the backfilled rows: effective |
| `module-row-status.test.ts` | one case per reason row above |
| Settings modules page test | three groups render; dependant note shows |
| `sdk/src/settings-catalog.test.ts` | the seven defaults are off, everything else on |

Run only these files. Then the web type check (`pnpm exec tsc --noEmit -p tsconfig.json`).

## Deliverables

- Pull request into `feat/product-modules-and-navigation` titled `feat(modules): Start new organizations with advanced modules off`.
- Report at `plans/product-modules-and-navigation/reports/03-advanced-modules-off-by-default.md`.
