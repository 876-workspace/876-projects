-- Read-only deployment preflight for migration
-- 20261014141500_module_state_audit (software -> documentation).
--
-- Run against EACH environment database before applying the migration
-- and record the four counts. The migration aborts with
-- 'Conflicting software and documentation module overrides' when the
-- conflicting-pairs count is nonzero; resolve those tenants
-- explicitly (pick the intended durable is_enabled value, delete the
-- losing row) and re-run this preflight before migrating.
--
-- Expected before rollout: conflicting_pairs = 0.

-- 1. Legacy software override rows that the migration will move.
SELECT count(*) AS legacy_software_rows
FROM "projects_organization_modules"
WHERE "module" = 'software';

-- 2. Existing documentation override rows.
SELECT count(*) AS documentation_rows
FROM "projects_organization_modules"
WHERE "module" = 'documentation';

-- 3. Tenants carrying both a software and a documentation row.
SELECT count(*) AS tenants_with_both
FROM "projects_organization_modules" legacy
JOIN "projects_organization_modules" canonical
  ON canonical."tenant_id" = legacy."tenant_id"
  AND canonical."module" = 'documentation'
WHERE legacy."module" = 'software';

-- 4. Conflicting pairs (must be 0 before rollout).
SELECT count(*) AS conflicting_pairs
FROM "projects_organization_modules" legacy
JOIN "projects_organization_modules" canonical
  ON canonical."tenant_id" = legacy."tenant_id"
  AND canonical."module" = 'documentation'
WHERE legacy."module" = 'software'
  AND legacy."is_enabled" <> canonical."is_enabled";

-- 5. Detail for reconciliation when conflicting_pairs > 0.
SELECT
  legacy."tenant_id" AS tenant_id,
  legacy."is_enabled" AS software_enabled,
  canonical."is_enabled" AS documentation_enabled
FROM "projects_organization_modules" legacy
JOIN "projects_organization_modules" canonical
  ON canonical."tenant_id" = legacy."tenant_id"
  AND canonical."module" = 'documentation'
WHERE legacy."module" = 'software'
  AND legacy."is_enabled" <> canonical."is_enabled"
ORDER BY legacy."tenant_id";
