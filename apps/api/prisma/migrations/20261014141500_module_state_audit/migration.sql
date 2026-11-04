BEGIN;

ALTER TABLE "projects_organization_modules" ADD COLUMN "updated_by" TEXT;

-- Preserve durable disables when software knowledge moves to documentation.
-- Conflicting explicit overrides require an operator decision before rollout.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "projects_organization_modules" legacy
    JOIN "projects_organization_modules" canonical
      ON canonical."tenant_id" = legacy."tenant_id"
      AND canonical."module" = 'documentation'
    WHERE legacy."module" = 'software'
      AND legacy."is_enabled" <> canonical."is_enabled"
  ) THEN
    RAISE EXCEPTION 'Conflicting software and documentation module overrides';
  END IF;
END $$;

DELETE FROM "projects_organization_modules" legacy
USING "projects_organization_modules" canonical
WHERE legacy."tenant_id" = canonical."tenant_id"
  AND legacy."module" = 'software'
  AND canonical."module" = 'documentation'
  AND legacy."is_enabled" = canonical."is_enabled";

UPDATE "projects_organization_modules"
SET "module" = 'documentation'
WHERE "module" = 'software';

-- Absence owns the enabled catalog default; retain actual disables only.
DELETE FROM "projects_organization_modules"
WHERE "module" = 'documentation' AND "is_enabled" = TRUE;

COMMIT;
