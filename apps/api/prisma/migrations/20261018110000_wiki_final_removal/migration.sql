-- Wiki final removal (clean-break Docs v2 architecture).
--
-- This ends the transitional state that 20260926000000_collaboration_portal
-- (allow_wiki), the Wiki cutover chain and 20261017200000_docs_purity_contract
-- left behind: canonical Plans hold all Plan content, native Docs hold all
-- software documentation, so Wiki persistence and Wiki-derived compatibility
-- columns have no supported consumer. A separate legacy contract-release
-- program is not planned or required; removal happens here, once the
-- extraction verification passed in 20261017200000_docs_purity_contract and
-- Plan pins resolve canonically (20261018020000_plan_pin_integrity,
-- 20261018050000_canonical_plan_pins).
--
-- In order:
--   1. gates: Wiki plan-class rows and Plan-backed Docs rows must already be
--      represented in canonical Plans with identical IDs (the backfills in
--      20261017190000_docs_plans_domain and the verification gates upstream
--      guarantee this on every database that reached this migration);
--   2. delete archived Plan-backed Docs rows and their dependent history plus
--      wiki:-prefixed alias remnants, both retired product artifacts;
--   3. drop the Wiki compatibility columns on Docs tables and the
--      projects_client_grants.allow_wiki portal grant flag;
--   4. drop the projects_wiki_* tables.
-- Shared databases reach this migration through prisma migrate deploy; fresh
-- databases run the full chain including the historical Wiki creation
-- migrations, so the deletions and drops must tolerate both shapes.
BEGIN;

-- Gate 1: every Wiki plan-class row is extracted into canonical Plans with
-- the identical ID before its storage is removed.
DO $$
BEGIN
  IF to_regclass('public.projects_wiki_pages') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM "projects_wiki_pages" w
      WHERE w."kind" IN ('issue-plan', 'plan', 'specification')
        AND NOT EXISTS (
          SELECT 1 FROM "projects_plans" p WHERE p."id" = w."id"
        )
    ) THEN
      RAISE EXCEPTION 'Wiki plan extraction incomplete; wiki removal aborted';
    END IF;
  END IF;
END $$;

-- Gate 2: native Plan-backed Docs rows without a Wiki source resolve into
-- canonical Plans with identical IDs. Databases that already removed the
-- wiki_* compatibility columns treat every remaining plan row as native.
DO $$
DECLARE
  docs_pages_has_wiki_source_id BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'projects_docs_pages'
      AND column_name = 'wiki_source_id'
  ) INTO docs_pages_has_wiki_source_id;

  IF docs_pages_has_wiki_source_id THEN
    IF EXISTS (
      SELECT 1 FROM "projects_docs_pages" d
      WHERE d."plan_kind" IS NOT NULL
        AND to_jsonb(d)->>'wiki_source_id' IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM "projects_plans" p WHERE p."id" = d."id"
        )
    ) THEN
      RAISE EXCEPTION
        'Plan-backed Docs extraction incomplete; wiki removal aborted';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM "projects_docs_pages" d
      WHERE d."plan_kind" IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM "projects_plans" p WHERE p."id" = d."id"
        )
    ) THEN
      RAISE EXCEPTION
        'Plan-backed Docs extraction incomplete; wiki removal aborted';
    END IF;
  END IF;
END $$;

-- Delete archived Plan-backed Docs pages: their content lives in canonical
-- Plans (identical IDs, verified bodies); archived rows are not retained.
-- Revisions, sections, publications, search documents, navigation and links
-- from these pages die through the page delete cascades.
CREATE TEMPORARY TABLE "_wiki_removal_plan_docs_pages" ON COMMIT DROP AS
SELECT "id" FROM "projects_docs_pages" WHERE "plan_kind" IS NOT NULL;

-- Document links pointing at the retired pages would dangle; their target
-- relationship carries no foreign key on the target id.
DELETE FROM "projects_docs_page_links"
WHERE "target_type" IN ('docs-page', 'plan')
  AND "target_id" IN (SELECT "id" FROM "_wiki_removal_plan_docs_pages");

-- Software entity links that subject retired Wiki pages have no remaining
-- referent; the generic link table carries no foreign key on the subject id.
DELETE FROM "projects_software_entity_links"
WHERE "subject_type" = 'wiki-page'
  AND NOT EXISTS (
    SELECT 1 FROM "projects_docs_pages" d WHERE d."id" = "subject_id"
  );

DELETE FROM "projects_docs_pages"
WHERE "id" IN (SELECT "id" FROM "_wiki_removal_plan_docs_pages");

-- Wiki legacy aliases never supported current-product routes; Docs aliases
-- exist only for legitimate current Docs rename continuity.
DELETE FROM "projects_docs_aliases" WHERE "alias" LIKE 'wiki:%';

-- Drop Wiki compatibility columns on Docs and the retired portal grant flag.
ALTER TABLE "projects_docs_pages"
  DROP COLUMN IF EXISTS "plan_kind",
  DROP COLUMN IF EXISTS "plan_status",
  DROP COLUMN IF EXISTS "plan_summary",
  DROP COLUMN IF EXISTS "plan_source_ref",
  DROP COLUMN IF EXISTS "wiki_current_revision_id",
  DROP COLUMN IF EXISTS "wiki_issue_id",
  DROP COLUMN IF EXISTS "wiki_run_id",
  DROP COLUMN IF EXISTS "wiki_source_id";

ALTER TABLE "projects_docs_revisions"
  DROP COLUMN IF EXISTS "plan_revision_number",
  DROP COLUMN IF EXISTS "plan_status",
  DROP COLUMN IF EXISTS "plan_summary",
  DROP COLUMN IF EXISTS "plan_source_ref",
  DROP COLUMN IF EXISTS "wiki_source_ref";

ALTER TABLE "projects_docs_page_links"
  DROP COLUMN IF EXISTS "wiki_source_id";

ALTER TABLE "projects_client_grants" DROP COLUMN IF EXISTS "allow_wiki";

-- Drop the Wiki tables. CASCADE sheds any residual inbound foreign keys;
-- nothing in the current schema reads these tables.
DROP TABLE IF EXISTS "projects_wiki_page_associations" CASCADE;
DROP TABLE IF EXISTS "projects_wiki_plan_supersessions" CASCADE;
DROP TABLE IF EXISTS "projects_wiki_plan_metadata" CASCADE;
DROP TABLE IF EXISTS "projects_wiki_revisions" CASCADE;
DROP TABLE IF EXISTS "projects_wiki_pages" CASCADE;

COMMIT;
