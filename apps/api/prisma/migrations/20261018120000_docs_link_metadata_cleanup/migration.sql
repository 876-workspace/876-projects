-- Link metadata belonged to the retired Plan-backed Docs association model.
-- Plans now own their own association metadata in projects_plan_associations.
ALTER TABLE "projects_docs_page_links" DROP COLUMN "metadata";
