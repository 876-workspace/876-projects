-- D07: Docs module on by default for every project; approval off.
--
-- 1. Self-hosted / local provider module grants (`projects_local_modules`):
--    Enable `documentation` for any existing local organization that has no
--    explicit `documentation` setting (and no legacy `software` disable, which
--    `module-state.service.ts` treats as the historical docs veto).
-- Rows are inserted for local orgs only; org tables are untouched.
INSERT INTO "projects_local_modules" ("organizationId", "key", "enabled")
SELECT org."id", 'documentation', TRUE
FROM "projects_local_organizations" org
WHERE NOT EXISTS (
  SELECT 1
  FROM "projects_local_modules" existing
  WHERE existing."organizationId" = org."id"
    AND existing."key" = 'documentation'
)
  AND NOT EXISTS (
    SELECT 1
    FROM "projects_local_modules" legacy
    WHERE legacy."organizationId" = org."id"
      AND legacy."key" = 'software'
      AND legacy."enabled" = FALSE
  )
ON CONFLICT ("organizationId", "key") DO NOTHING;

-- 2. Docs approval (`preference_values`, key `docs.approval`):
--    `docs.approval` is a sparse-override preference whose catalog default is
--    `'off'` (`sdk/src/preferences/catalog.ts`). Existing projects with no
--    explicit setting already resolve to `'off'` and publish immediately after
--    validation. No project-scoped `'off'` rows are inserted here because doing
--    so would override explicit organization- or team-scoped `'on'` settings
--    and break preference inheritance.
--
-- 3. Project docs config (`projects_docs_project_configs`):
--    Stores category archetypes, profile, and repo-write policy only (not
--    module enablement or approval). No empty rows are inserted because absence
--    triggers automatic archetype inference on first read.
