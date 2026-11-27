-- 20261127010000_one_project_roster copied a collaborator's role onto the lead's
-- roster row, which could downgrade the Project lead. The lead's row is always
-- `lead`: restore it wherever it was lowered. Idempotent.
UPDATE "projects_project_members" m
SET "role" = 'lead'
FROM "projects_projects" p
WHERE p."tenant_id" = m."tenant_id" AND p."id" = m."project_id"
  AND p."lead_user_id" IS NOT NULL AND m."user_id" = p."lead_user_id"
  AND m."role" <> 'lead';
