-- M6 Wiki cutover: plans are Docs-owned; Wiki is deleted completely.
--
-- 1. Delete every wiki:-prefixed Docs alias. Wiki ids die with the Wiki
--    tables; kept plan pages resolve by Docs id or key from here on.
-- 2. Purge migrated non-plan Wiki copies from Docs tables. Rows with
--    planKind set are the live plans product and stay; native Docs rows
--    (no wiki source) stay. Children cascade off the deleted pages.
-- 3. Null plan pins and doc links that reference dead Wiki ids, and drop
--    adoption/association rows that cannot survive the cutover.
-- 4. Drop the M3 compat columns.
-- 5. Drop the Wiki tables and the portal Wiki grant flag.
--
-- No Wiki content is migrated: per directive, Wiki data is deleted.

DELETE FROM "projects_docs_aliases" WHERE "alias" LIKE 'wiki:%';

DELETE FROM "projects_docs_pages"
WHERE "wiki_source_id" IS NOT NULL AND "plan_kind" IS NULL;

-- Plan pins reference Wiki ids; new pins use Docs ids.
UPDATE "projects_runs" SET "plan_page_id" = NULL, "plan_revision_id" = NULL
WHERE "plan_page_id" IS NOT NULL OR "plan_revision_id" IS NOT NULL;
UPDATE "projects_run_tasks" SET "plan_page_id" = NULL
WHERE "plan_page_id" IS NOT NULL;
DELETE FROM "projects_run_plan_adoptions";

-- Entity links and doc pointers into dead Wiki pages.
DELETE FROM "projects_software_entity_links" WHERE "subject_type" = 'wiki-page';
UPDATE "projects_software_entities" SET "doc_page_id" = NULL
WHERE "doc_page_id" IS NOT NULL
  AND "doc_page_id" NOT IN (SELECT "id" FROM "projects_docs_pages");

-- M3 compat columns. The revision-level plan_* columns stay: run pins
-- resolve a historical revision with its own status/summary/sourceRef.
ALTER TABLE "projects_docs_pages" DROP COLUMN "wiki_issue_id";
ALTER TABLE "projects_docs_pages" DROP COLUMN "wiki_run_id";
ALTER TABLE "projects_docs_pages" DROP COLUMN "wiki_source_id";
ALTER TABLE "projects_docs_pages" DROP COLUMN "wiki_current_revision_id";
ALTER TABLE "projects_docs_revisions" DROP COLUMN "wiki_source_ref";
ALTER TABLE "projects_docs_page_links" DROP COLUMN "wiki_source_id";

-- Portal Wiki grant flag: the Wiki product is gone.
ALTER TABLE "projects_client_grants" DROP COLUMN "allow_wiki";

-- Wiki tables. CASCADE sheds the RunTask plan-pin foreign key; the
-- projects_run_tasks.plan_page_id column itself stays as a Docs id ref.
DROP TABLE "projects_wiki_plan_supersessions";
DROP TABLE "projects_wiki_plan_metadata";
DROP TABLE "projects_wiki_page_associations";
DROP TABLE "projects_wiki_revisions";
DROP TABLE "projects_wiki_pages" CASCADE;
