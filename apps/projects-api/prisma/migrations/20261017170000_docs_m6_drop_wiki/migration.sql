-- M6 Wiki cutover: Wiki data is discarded completely; native Docs survives.
--
-- Discard ALL Wiki data,
-- including old Wiki-backed Plans and earlier Wiki-imported Docs copies. No
-- Wiki content is transferred into Docs: nothing is copied, moved, or
-- rehomed. Native Docs pages, revisions, history, run pins, and adoptions
-- that reference surviving records stay untouched.
--
-- Explicit transaction keeps the discard snapshots and destructive DDL atomic.
BEGIN;
--
-- Discarded set:
--   * every Wiki original (the projects_wiki_* tables are dropped below), and
--   * every Docs page with wiki_source_id IS NOT NULL, whatever its
--     plan_kind (imported Wiki-backed Plans go too: no plan_kind exception).
-- Reference clearing touches ONLY rows that point at discarded pages or at
-- revisions of discarded pages (each pin column is cleared independently, so
-- a native page pin never falls off with a discarded revision pin):
--   * projects_runs.plan_page_id / plan_revision_id are nulled only when
--     they reference a discarded id (native pins survive);
--   * projects_run_tasks.plan_page_id likewise (pins to Wiki originals also
--     fall off via the pre-existing ON DELETE SET NULL pin FK when the Wiki
--     tables drop);
--   * projects_run_plan_adoptions rows referencing a discarded page or
--     revision are deleted (native adoptions survive);
--   * projects_software_entities.doc_page_id pointers at discarded pages are
--     nulled so no entity points at a deleted page;
--   * projects_docs_page_links with target_type 'docs-page' naming a
--     discarded page are deleted (links FROM discarded pages, wiki:-prefixed
--     aliases, sections, revisions, publications, search documents, and
--     navigation rows die through the page-delete cascades);
--   * projects_software_entity_links with subject_type 'wiki-page' die with
--     their Wiki subjects.
-- Then the M3 compat columns, the portal Wiki grant flag, and the Wiki tables
-- are removed. Dropping projects_wiki_pages with CASCADE sheds the RunTask
-- plan-pin foreign key, which is exactly what the committed post-cutover
-- schema records (no such relation remains there).

-- Snapshot the discard set before any delete drops the marker columns.
CREATE TEMPORARY TABLE "_m6_discarded_docs_pages" ON COMMIT DROP AS
SELECT "id" FROM "projects_docs_pages" WHERE "wiki_source_id" IS NOT NULL;

CREATE TEMPORARY TABLE "_m6_discarded_docs_revisions" ON COMMIT DROP AS
SELECT "r"."id" FROM "projects_docs_revisions" AS "r"
WHERE "r"."page_id" IN (SELECT "id" FROM "_m6_discarded_docs_pages");

CREATE TEMPORARY TABLE "_m6_discarded_wiki_pages" ON COMMIT DROP AS
SELECT "id" FROM "projects_wiki_pages";

CREATE TEMPORARY TABLE "_m6_discarded_wiki_revisions" ON COMMIT DROP AS
SELECT "id" FROM "projects_wiki_revisions";

-- Derived links that would dangle once discarded pages are gone.
DELETE FROM "projects_docs_page_links"
WHERE "target_type" = 'docs-page'
  AND "target_id" IN (SELECT "id" FROM "_m6_discarded_docs_pages");

DELETE FROM "projects_docs_aliases" WHERE "alias" LIKE 'wiki:%';

-- Run pins: clear per column, only references at discarded records.
UPDATE "projects_runs" SET "plan_page_id" = NULL
WHERE "plan_page_id" IN (SELECT "id" FROM "_m6_discarded_docs_pages")
   OR "plan_page_id" IN (SELECT "id" FROM "_m6_discarded_wiki_pages");

UPDATE "projects_runs" SET "plan_revision_id" = NULL
WHERE "plan_revision_id" IN (SELECT "id" FROM "_m6_discarded_docs_revisions")
   OR "plan_revision_id" IN (SELECT "id" FROM "_m6_discarded_wiki_revisions");

UPDATE "projects_run_tasks" SET "plan_page_id" = NULL
WHERE "plan_page_id" IN (SELECT "id" FROM "_m6_discarded_docs_pages")
   OR "plan_page_id" IN (SELECT "id" FROM "_m6_discarded_wiki_pages");

DELETE FROM "projects_run_plan_adoptions"
WHERE "plan_page_id" IN (SELECT "id" FROM "_m6_discarded_docs_pages")
   OR "plan_page_id" IN (SELECT "id" FROM "_m6_discarded_wiki_pages")
   OR "plan_revision_id" IN (SELECT "id" FROM "_m6_discarded_docs_revisions")
   OR "plan_revision_id" IN (SELECT "id" FROM "_m6_discarded_wiki_revisions");

-- Entity doc pointers and Wiki-subject links.
UPDATE "projects_software_entities" SET "doc_page_id" = NULL
WHERE "doc_page_id" IN (SELECT "id" FROM "_m6_discarded_docs_pages")
   OR "doc_page_id" IN (SELECT "id" FROM "_m6_discarded_wiki_pages");

DELETE FROM "projects_software_entity_links" WHERE "subject_type" = 'wiki-page';

-- Purge the imported copies. Page-delete cascades remove sections,
-- revisions (+ revision sections), navigation, aliases, publications,
-- generated sources (via sections), search documents, outbound page links,
-- and baseline entries; self-parent and navigation-parent pointers on
-- surviving rows fall back via their ON DELETE SET NULL rules.
DELETE FROM "projects_docs_pages"
WHERE "id" IN (SELECT "id" FROM "_m6_discarded_docs_pages");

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

-- Wiki tables. The pages drop uses CASCADE to shed the RunTask plan-pin
-- foreign key; the projects_run_tasks.plan_page_id column itself stays as a
-- Docs id ref. Remaining Wiki associations/metadata/supersessions/revisions
-- are removed with their parents.
DROP TABLE "projects_wiki_plan_supersessions";
DROP TABLE "projects_wiki_plan_metadata";
DROP TABLE "projects_wiki_page_associations";
DROP TABLE "projects_wiki_revisions";
DROP TABLE "projects_wiki_pages" CASCADE;
COMMIT;
