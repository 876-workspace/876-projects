-- M6b Wiki-purge repair: converges databases where the ORIGINAL M6
-- (20261017170000 as first committed: it preserved imported Wiki plan copies
-- and zeroed every run pin and adoption, including native Docs ones) already
-- applied. No-ops where the corrected M6 ran.
--
-- Origin detection: every statement is guarded (IF EXISTS / existence
-- checks), so this migration is safe on both lineages:
--   * corrected-M6 databases: Wiki tables/columns are already gone and
--     references already cleared -> every statement is a no-op;
--   * original-M6 databases: leftover Wiki remnants are removed without
--     touching surviving records.
-- Explicit transaction keeps the cleanup atomic.
--
-- Honest limits (unrepairable by SQL, by design -- this migration never
-- guesses, copies, or fabricates content):
--   * imported Wiki plan copies the original M6 preserved are no longer
--     identifiable: the wiki_source_id marker column and the Wiki tables are
--     gone, so no statement here can distinguish those rows from native Docs
--     plans. They remain as Docs records; a preserved copy identified out of
--     band is deleted through the Docs product path, never by heuristics.
--   * run pins and adoption rows the original M6 zeroed/deleted cannot be
--     reconstructed; affected runs carry no pin until re-pinned by the owner.
--   * this migration performs purge and dangling-reference cleanup only.

BEGIN;

-- Residual Wiki tables, whichever lineage left them behind. The pages drop
-- keeps CASCADE so a surviving RunTask plan-pin FK can never block it.
DROP TABLE IF EXISTS "projects_wiki_plan_supersessions";
DROP TABLE IF EXISTS "projects_wiki_plan_metadata";
DROP TABLE IF EXISTS "projects_wiki_page_associations";
DROP TABLE IF EXISTS "projects_wiki_revisions";
DROP TABLE IF EXISTS "projects_wiki_pages" CASCADE;

-- Residual M3 compat columns and the portal Wiki grant flag.
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "wiki_issue_id";
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "wiki_run_id";
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "wiki_source_id";
ALTER TABLE "projects_docs_pages" DROP COLUMN IF EXISTS "wiki_current_revision_id";
ALTER TABLE "projects_docs_revisions" DROP COLUMN IF EXISTS "wiki_source_ref";
ALTER TABLE "projects_docs_page_links" DROP COLUMN IF EXISTS "wiki_source_id";
ALTER TABLE "projects_client_grants" DROP COLUMN IF EXISTS "allow_wiki";

-- Residual Wiki-derived rows (no-ops when the corrected M6 already purged them).
DELETE FROM "projects_docs_aliases" WHERE "alias" LIKE 'wiki:%';
DELETE FROM "projects_software_entity_links" WHERE "subject_type" = 'wiki-page';

-- The original M6 deleted imported non-plan copies but left inbound
-- docs-page links naming them dangling. Remove exactly those: links whose
-- docs-page target no longer exists. Other target types reference other
-- tables and are out of scope here.
DELETE FROM "projects_docs_page_links"
WHERE "target_type" = 'docs-page'
  AND "target_id" NOT IN (SELECT "id" FROM "projects_docs_pages");
COMMIT;
